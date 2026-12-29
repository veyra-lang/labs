#include "VeyraHost.h"
#include <cstdint>
#include <cstdio>
#include <fstream>
#include <iterator>
#include <vector>

// The same host that the ActorComponent owns. No Unreal headers are needed.
int main()
{
    std::ifstream File("../Plugins/VeyraGame/Content/art.bin", std::ios::binary);
    if (!File.is_open()) return 1;
    std::vector<uint8_t> Art((std::istreambuf_iterator<char>(File)), std::istreambuf_iterator<char>());
    FVeyraHost A, B;
    if (!A.Start(Art.data(), Art.size()) || !B.Start(Art.data(), Art.size())) return 2;
    if (!A.Read() || !B.Read() || A.Read()->tick || B.Read()->tick) return 3;
    const auto Count = vgp_recorded_count();
    if (Count && !A.Reset(true)) return 4;
    for (uint32_t Frame = 0; Count && !A.Ended() && Frame <= Count * 10u; ++Frame)
        if (!A.Advance(100000000)) return 5;
    const vg_frame* Result = A.Read();
    if (!Result || Result->tick != static_cast<int32_t>(Count) || B.Read()->tick != 0 ||
        (Count && vgp_verify(A.Handle()) != VGP_OK)) return 6;
    const auto Hz = Result->hz;
    const auto Layout = *vgp_size(A.Handle());
    std::vector<uint8_t> Pixels(Layout.width * Layout.height * 4);
    if (vgp_copy(A.Handle(), Pixels.data(), Pixels.size(), Layout.width * 4, VGP_BGRA8)) return 7;
    uint32_t Hash = 2166136261u;
    for (size_t I = 0; I < Pixels.size(); I += 4)
    {
        if (Pixels[I + 3] != 255) return 8;
        const uint32_t Word = uint32_t(Pixels[I]) | (uint32_t(Pixels[I + 1]) << 8) |
            (uint32_t(Pixels[I + 2]) << 16) | 0xff000000u;
        Hash = (Hash ^ Word) * 16777619u;
    }
    std::vector<uint8_t> Checkpoint(vgp_save_size(A.Handle()));
    if (Checkpoint.empty() || vgp_save(A.Handle(), Checkpoint.data(), Checkpoint.size())) return 9;
    if (!B.Load(Checkpoint.data(), Checkpoint.size()) || !vgp_paused(B.Handle()) ||
        B.Read()->tick != static_cast<int32_t>(Count)) return 10;
    std::vector<uint8_t> Restored(Pixels.size());
    if (vgp_copy(B.Handle(), Restored.data(), Restored.size(), Layout.width * 4, VGP_BGRA8) ||
        Pixels != Restored) return 11;
    Checkpoint.back() ^= 1;
    if (B.Load(Checkpoint.data(), Checkpoint.size()) || B.Read()->tick != static_cast<int32_t>(Count)) return 12;
    if (!A.Reset(false) || A.Read()->tick || !A.Pause(true) || !A.Advance(100000000) || A.Read()->tick) return 13;
    if (!A.Pause(false)) return 14;
    A.SetControls(1, true, true, .5, .5);
    A.SetControls(0, true, false, .5, .5);
    if (!A.Advance(100000000) || !A.Read() || (Hz >= 10 && !A.Read()->tick)) return 15;
    std::printf("Veyra C++ bridge verified %u ticks at %d Hz, BGRA frame %08x\n", Count, Hz, Hash);
    return 0;
}
