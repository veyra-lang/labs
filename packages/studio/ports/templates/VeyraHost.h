#pragma once
#include "Generated/veyra_port.h"

// This class also runs in Tests/Host.cpp, independent of editor headers.
class FVeyraHost final
{
public:
    FVeyraHost() = default;
    FVeyraHost(const FVeyraHost&) = delete;
    FVeyraHost& operator=(const FVeyraHost&) = delete;
    ~FVeyraHost() { vgp_close(Game); }

    bool Start(const void* Art, size_t Bytes)
    {
        if (Game || vgp_abi() != VGP_ABI) return false;
        vgp_options Config;
        vgp_defaults(&Config);
        return vgp_open(&Game, &Config, Art, Bytes) == VGP_OK;
    }

    bool Reset(bool bReplay)
    {
        if ((bReplay ? vgp_replay_begin(Game) : vgp_reset(Game)) != VGP_OK) return false;
        bPlayingRecording = bReplay;
        ClearInput();
        return true;
    }

    bool Pause(bool bPause)
    {
        if (vgp_pause(Game, bPause) != VGP_OK) return false;
        ClearInput();
        return true;
    }

    bool Load(const void* Data, size_t Bytes)
    {
        if (vgp_load(Game, Data, Bytes) != VGP_OK) return false;
        bPlayingRecording = false;
        ClearInput();
        return true;
    }

    void SetControls(uint32_t Buttons, bool bHasPointer, bool bPressed, double U, double V)
    {
        if (!Game || bPlayingRecording || vgp_paused(Game)) return;
        // Hold one pending press until a simulation tick sees it. Motion and
        // hover still use the latest normalized coordinates.
        Pending |= Buttons & ~Held;
        Held = Buttons;
        if (bHasPointer && bPressed && !bDown)
        {
            Tap = vgp_command(0, 1, 1, U, V);
            bHasTap = true;
        }
        bDown = bHasPointer && bPressed;
        Pointer = vgp_command(0, bHasPointer, bPressed, U, V);
    }

    bool Advance(uint64_t ElapsedNs)
    {
        const vg_frame* Frame = Read();
        if (!Frame) return false;
        if (bPlayingRecording) return vgp_advance(Game, ElapsedNs, nullptr) == VGP_OK;
        if (vgp_paused(Game) || Ended()) return true;
        if (ElapsedNs > VGP_MAX_ELAPSED_NS) ElapsedNs = VGP_MAX_ELAPSED_NS;
        Carry += ElapsedNs * static_cast<uint32_t>(Frame->hz);
        while (Carry >= UINT64_C(1000000000) && !Ended())
        {
            const int32_t Word = bHasTap ? Tap : Pointer;
            const int32_t Actions = vgp_command(Held | Pending, 0, 0, 0., 0.);
            Pending = 0;
            bHasTap = false;
            if (vgp_step(Game, Actions | Word) != VGP_OK) return false;
            Carry -= UINT64_C(1000000000);
        }
        return true;
    }

    bool Ended() const
    {
        const vg_frame* Frame = Read();
        return !Frame || Frame->result != VG_RUNNING ||
            (bPlayingRecording && static_cast<uint32_t>(Frame->tick) >= vgp_recorded_count());
    }
    const vg_frame* Read() const { return vgp_read(Game); }
    vgp_game* Handle() const { return Game; }

private:
    void ClearInput()
    {
        Carry = 0;
        Held = Pending = 0;
        Tap = Pointer = 0;
        bHasTap = bDown = false;
    }
    vgp_game* Game = nullptr;
    uint64_t Carry = 0;
    uint32_t Held = 0, Pending = 0;
    int32_t Pointer = 0, Tap = 0;
    bool bHasTap = false, bDown = false, bPlayingRecording = false;
};
