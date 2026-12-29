#pragma once
#include "CoreMinimal.h"
#include "Components/ActorComponent.h"
#include "VeyraGameComponent.generated.h"

class UTexture2D;
class FVeyraHost;
struct FVeyraFrameTransfer;

/** A single Veyra simulation. One component per instance, no shared state. */
UCLASS(BlueprintType, ClassGroup=(Veyra), meta=(BlueprintSpawnableComponent))
class VEYRAGAME_API UVeyraGameComponent final : public UActorComponent
{
    GENERATED_BODY()

public:
    UVeyraGameComponent();

    /** Low bits select the project's actions. The pointer uses normalised board coordinates. */
    UFUNCTION(BlueprintCallable, Category="Veyra")
    void SetControls(int32 ActionBits, bool bHasPointer, bool bPressed, FVector2D BoardPosition);

    UFUNCTION(BlueprintCallable, Category="Veyra")
    bool ResetGame();

    /** Starts the bundled recording from the beginning. Save first to keep the current run. */
    UFUNCTION(BlueprintCallable, Category="Veyra")
    bool StartReplay();

    UFUNCTION(BlueprintPure, Category="Veyra")
    bool IsReplayMatch() const;

    UFUNCTION(BlueprintCallable, Category="Veyra")
    bool SetSimulationPaused(bool bPause);

    /** Store the bytes in your SaveGame object. Returns false if the command history is full. */
    UFUNCTION(BlueprintCallable, Category="Veyra")
    bool SaveCheckpoint(TArray<uint8>& Data) const;

    /** A successful load pauses. Invalid checkpoints leave the running game untouched. */
    UFUNCTION(BlueprintCallable, Category="Veyra")
    bool LoadCheckpoint(const TArray<uint8>& Data);

    /** Call on Tick to refresh a UMG Image or a dynamic material. No texture is created until requested. */
    UFUNCTION(BlueprintCallable, Category="Veyra")
    UTexture2D* UpdateGameTexture();

    UFUNCTION(BlueprintPure, Category="Veyra")
    int32 GetEventCount() const;

    /** Serial and tick identify one transient effect in the current simulation. */
    UFUNCTION(BlueprintPure, Category="Veyra")
    bool ReadEvent(int32 Index, int32& Kind, int32& Serial, int32& Tick, FVector2D& Position,
                   FVector2D& Velocity, double& Value, double& Age) const;

    /** Returns -1 on failure, 0 while running, 1 for a win and 2 for a loss. */
    UFUNCTION(BlueprintPure, Category="Veyra")
    int32 GetOutcome() const;

    UFUNCTION(BlueprintPure, Category="Veyra")
    int32 GetSimulationTick() const;

    UFUNCTION(BlueprintPure, Category="Veyra")
    bool ReadValue(int32 Index, double& Value) const;

    /** World positions are in Unreal centimetres, with up along Z. */
    UFUNCTION(BlueprintPure, Category="Veyra")
    bool ReadNode(int32 Index, FVector& Location, bool& bEnabled, bool& bActive) const;

    UFUNCTION(BlueprintPure, Category="Veyra")
    int32 GetShapeCount() const;

    /** Board coordinates use the original project rectangle, origin at top left. */
    UFUNCTION(BlueprintPure, Category="Veyra")
    bool ReadShape(int32 Index, int32& Layer, int32& Row, FVector2D& Position,
                   FVector2D& Size, double& Angle, FLinearColor& Color) const;

protected:
    virtual void BeginPlay() override;
    virtual void EndPlay(const EEndPlayReason::Type Reason) override;
    virtual void TickComponent(float DeltaTime, ELevelTick TickType,
        FActorComponentTickFunction* ThisTickFunction) override;
private:
    TSharedPtr<FVeyraHost> Runtime;
    TSharedPtr<FVeyraFrameTransfer, ESPMode::ThreadSafe> Pending[2];
    UPROPERTY(Transient)
    TObjectPtr<UTexture2D> Screen = nullptr;
    int32 LastUploadedTick = -1;
};
