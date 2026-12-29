#include "VeyraGameComponent.h"
#include "VeyraHost.h"
#include "Engine/Texture2D.h"
#include "Interfaces/IPluginManager.h"
#include "Misc/App.h"
#include "Misc/FileHelper.h"
#include "Misc/Paths.h"
#include "RHI.h"

// The render thread owns its own reference until the upload completes.
// It never borrows a component, UObject or simulation pointer.
struct FVeyraFrameTransfer
{
    FVeyraFrameTransfer(uint32 Width, uint32 Height)
        : Region(0, 0, 0, 0, Width, Height)
    {
        Pixels.SetNumUninitialized(static_cast<int32>(Width * Height * 4));
    }
    FUpdateTextureRegion2D Region;
    TArray<uint8> Pixels;
};

UVeyraGameComponent::UVeyraGameComponent()
{
    PrimaryComponentTick.bCanEverTick = true;
}

void UVeyraGameComponent::BeginPlay()
{
    Super::BeginPlay();
    ResetGame();
}

void UVeyraGameComponent::EndPlay(const EEndPlayReason::Type Reason)
{
    Runtime.Reset();
    for (auto& Transfer : Pending) Transfer.Reset();
    Screen = nullptr;
    LastUploadedTick = -1;
    Super::EndPlay(Reason);
}

bool UVeyraGameComponent::ResetGame()
{
    SetComponentTickEnabled(false);
    if (!Runtime)
    {
        const auto Plugin = IPluginManager::Get().FindPlugin(TEXT("VeyraGame"));
        TArray<uint8> Art;
        if (!Plugin || !FFileHelper::LoadFileToArray(Art,
            *FPaths::Combine(Plugin->GetBaseDir(), TEXT("Content"), TEXT("art.bin")))) return false;
        auto Game = MakeShared<FVeyraHost>();
        if (!Game->Start(Art.GetData(), static_cast<size_t>(Art.Num()))) return false;
        Runtime = MoveTemp(Game);
    }
    if (!Runtime->Reset(false)) return false;
    LastUploadedTick = -1;
    SetComponentTickEnabled(true);
    return true;
}

bool UVeyraGameComponent::StartReplay()
{
    if (!Runtime || !Runtime->Reset(true)) return false;
    LastUploadedTick = -1;
    SetComponentTickEnabled(true);
    return true;
}

bool UVeyraGameComponent::IsReplayMatch() const
{
    return Runtime && vgp_verify(Runtime->Handle()) == VGP_OK;
}

void UVeyraGameComponent::SetControls(int32 ActionBits, bool bHasPointer, bool bPressed, FVector2D BoardPosition)
{
    if (Runtime) Runtime->SetControls(static_cast<uint32>(ActionBits), bHasPointer, bPressed,
        BoardPosition.X, BoardPosition.Y);
}

bool UVeyraGameComponent::SetSimulationPaused(bool bPause)
{
    if (!Runtime || !Runtime->Pause(bPause)) return false;
    SetComponentTickEnabled(!bPause && !Runtime->Ended());
    return true;
}

bool UVeyraGameComponent::SaveCheckpoint(TArray<uint8>& Data) const
{
    Data.Reset();
    if (!Runtime) return false;
    const size_t Size = vgp_save_size(Runtime->Handle());
    if (!Size || Size > static_cast<size_t>(MAX_int32)) return false;
    Data.SetNumUninitialized(static_cast<int32>(Size));
    if (vgp_save(Runtime->Handle(), Data.GetData(), Size) == VGP_OK) return true;
    Data.Reset();
    return false;
}

bool UVeyraGameComponent::LoadCheckpoint(const TArray<uint8>& Data)
{
    if (!Runtime || !Runtime->Load(Data.GetData(), static_cast<size_t>(Data.Num()))) return false;
    LastUploadedTick = -1;
    SetComponentTickEnabled(false);
    return true;
}

void UVeyraGameComponent::TickComponent(float DeltaTime, ELevelTick TickType, FActorComponentTickFunction* ThisTickFunction)
{
    Super::TickComponent(DeltaTime, TickType, ThisTickFunction);
    if (!Runtime || !FMath::IsFinite(DeltaTime) || DeltaTime <= 0.f) return;
    const uint64 Nanos = static_cast<uint64>(FMath::Min(DeltaTime, 0.1f) * 1.0e9 + 0.5);
    if (!Runtime->Advance(Nanos) || Runtime->Ended()) SetComponentTickEnabled(false);
}

UTexture2D* UVeyraGameComponent::UpdateGameTexture()
{
    if (!Runtime || !FApp::CanEverRender() || IsRunningDedicatedServer()) return nullptr;
    const vg_frame* Frame = Runtime->Read();
    const vgp_layout* Size = vgp_size(Runtime->Handle());
    if (!Frame || !Size) return nullptr;
    if (!Screen)
    {
        Screen = UTexture2D::CreateTransient(static_cast<int32>(Size->width),
            static_cast<int32>(Size->height), PF_B8G8R8A8);
        if (!Screen) return nullptr;
        Screen->SRGB = true;
        Screen->NeverStream = true;
        Screen->UpdateResource();
    }
    if (LastUploadedTick == Frame->tick || !Screen->GetResource()) return Screen.Get();
    for (auto& Slot : Pending)
    {
        if (Slot && !Slot.IsUnique()) continue;
        if (!Slot) Slot = MakeShared<FVeyraFrameTransfer, ESPMode::ThreadSafe>(Size->width, Size->height);
        auto Transfer = Slot;
        const uint32 Pitch = Size->width * 4;
        if (vgp_copy(Runtime->Handle(), Transfer->Pixels.GetData(),
            static_cast<size_t>(Transfer->Pixels.Num()), Pitch, VGP_BGRA8) != VGP_OK) return nullptr;
        Screen->UpdateTextureRegions(0, 1, &Transfer->Region, Pitch, 4,
            Transfer->Pixels.GetData(), [Transfer](uint8*, const FUpdateTextureRegion2D*) { (void)Transfer; });
        LastUploadedTick = GetSimulationTick();
        break;
    }
    // A busy renderer skips this presentation. The next call retries the latest tick.
    return Screen.Get();
}

int32 UVeyraGameComponent::GetEventCount() const
{
    const vg_frame* Frame = Runtime ? Runtime->Read() : nullptr;
    return Frame ? Frame->eventCount : 0;
}

bool UVeyraGameComponent::ReadEvent(int32 Index, int32& Kind, int32& Serial, int32& Tick,
    FVector2D& Position, FVector2D& Velocity, double& Value, double& Age) const
{
    Kind = Serial = Tick = -1;
    Position = Velocity = FVector2D::ZeroVector;
    Value = Age = 0.0;
    const vg_frame* Frame = Runtime ? Runtime->Read() : nullptr;
    if (!Frame || Index < 0 || Index >= Frame->eventCount) return false;
    const vg_event& Event = Frame->events[Index];
    Kind = Event.kind;
    Serial = Event.serial;
    Tick = Event.tick;
    Position = FVector2D(Event.x, Event.y);
    Velocity = FVector2D(Event.dx, Event.dy);
    Value = Event.value;
    Age = Event.age;
    return true;
}

int32 UVeyraGameComponent::GetOutcome() const
{
    const vg_frame* Frame = Runtime ? Runtime->Read() : nullptr;
    return Frame ? Frame->result : -1;
}

int32 UVeyraGameComponent::GetSimulationTick() const
{
    const vg_frame* Frame = Runtime ? Runtime->Read() : nullptr;
    return Frame ? Frame->tick : 0;
}

bool UVeyraGameComponent::ReadValue(int32 Index, double& Value) const
{
    const vg_frame* Frame = Runtime ? Runtime->Read() : nullptr;
    Value = 0;
    if (!Frame || Index < 0 || Index >= Frame->valueCount) return false;
    Value = Frame->values[Index];
    return true;
}

bool UVeyraGameComponent::ReadNode(int32 Index, FVector& Location, bool& bEnabled, bool& bActive) const
{
    const vg_frame* Frame = Runtime ? Runtime->Read() : nullptr;
    Location = FVector::ZeroVector;
    bEnabled = bActive = false;
    if (!Frame || Index < 0 || Index >= Frame->nodeCount) return false;
    const vg_node& Node = Frame->nodes[Index];
    if (Index == @@PILOT@@ && Frame->valueCount > 7)
        Location = FVector(Frame->values[5], Frame->values[7], Frame->values[6]) * 100.0;
    else
        Location = FVector(Node.x, Node.z, Node.y) * 100.0;
    bEnabled = Node.enabled != 0;
    bActive = Node.active != 0;
    return true;
}

int32 UVeyraGameComponent::GetShapeCount() const
{
    const vg_frame* Frame = Runtime ? Runtime->Read() : nullptr;
    return Frame ? Frame->shapeCount : 0;
}

bool UVeyraGameComponent::ReadShape(int32 Index, int32& Layer, int32& Row, FVector2D& Position,
                                    FVector2D& Size, double& Angle, FLinearColor& Color) const
{
    const vg_frame* Frame = Runtime ? Runtime->Read() : nullptr;
    Layer = Row = -1;
    Position = Size = FVector2D::ZeroVector;
    Angle = 0.0;
    Color = FLinearColor::Transparent;
    if (!Frame || Index < 0 || Index >= Frame->shapeCount) return false;
    const vg_shape& Shape = Frame->shapes[Index];
    Layer = Shape.layer;
    Row = Shape.row;
    Position = FVector2D(Shape.x, Shape.y);
    Size = FVector2D(Shape.width, Shape.height);
    Angle = Shape.angle;
    Color = FLinearColor::FromSRGBColor(FColor((Shape.color >> 16) & 255, (Shape.color >> 8) & 255, Shape.color & 255));
    Color.A = static_cast<float>(Shape.alpha);
    return true;
}
