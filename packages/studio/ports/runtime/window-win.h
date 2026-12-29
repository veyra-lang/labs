#define WIN32_LEAN_AND_MEAN
#define NOMINMAX
#include <windows.h>
#include <windowsx.h>
static vg_game *playing;
static unsigned translate_key(WPARAM w, LPARAM l) {
    switch (w) {
    case VK_LEFT:
        return 1;
    case VK_RIGHT:
        return 2;
    case VK_UP:
        return 3;
    case VK_DOWN:
        return 4;
    case VK_SHIFT:
        return ((l >> 16) & 255) == 54 ? 6 : 5;
    case VK_CONTROL:
        return (l & (1L << 24)) ? 8 : 7;
    case VK_BACK:
        return 10;
    default:
        return w < 128 ? (unsigned)w : 0;
    }
}
static void present(HWND hwnd, HDC dc) {
    RECT bounds;
    GetClientRect(hwnd, &bounds);
    viewport(bounds.right, bounds.bottom);
    FillRect(dc, &bounds, (HBRUSH)GetStockObject(BLACK_BRUSH));
    BITMAPINFO info = {0};
    info.bmiHeader.biSize = sizeof(BITMAPINFOHEADER);
    info.bmiHeader.biWidth = W;
    info.bmiHeader.biHeight = -screenHeight;
    info.bmiHeader.biPlanes = 1;
    info.bmiHeader.biBitCount = 32;
    info.bmiHeader.biCompression = BI_RGB;
    StretchDIBits(dc, in.x, in.y, in.w, in.h, 0, 0, W, screenHeight, surface, &info, DIB_RGB_COLORS,
                  SRCCOPY);
}
static LRESULT CALLBACK window_events(HWND hwnd, UINT kind, WPARAM w, LPARAM l) {
    switch (kind) {
    case WM_CLOSE:
        DestroyWindow(hwnd);
        return 0;
    case WM_DESTROY:
        in.quit = 1;
        PostQuitMessage(0);
        return 0;
    case WM_ERASEBKGND:
        return 1;
    case WM_PAINT: {
        PAINTSTRUCT context;
        HDC dc = BeginPaint(hwnd, &context);
        present(hwnd, dc);
        EndPaint(hwnd, &context);
        return 0;
    }
    case WM_ACTIVATEAPP:
        in.active = !!w;
        if (!w)
            clear_input();
        return 0;
    case WM_KEYDOWN:
    case WM_KEYUP:
        key(playing, translate_key(w, l), kind == WM_KEYDOWN);
        return 0;
    case WM_MOUSEMOVE:
    case WM_LBUTTONDOWN:
    case WM_LBUTTONUP:
        if (kind == WM_LBUTTONDOWN)
            SetCapture(hwnd);
        pointer(GET_X_LPARAM(l), GET_Y_LPARAM(l), (w & MK_LBUTTON) != 0);
        if (kind == WM_LBUTTONUP)
            ReleaseCapture();
        return 0;
    case WM_CAPTURECHANGED:
        in.down = 0;
        return 0;
    default:
        return DefWindowProcW(hwnd, kind, w, l);
    }
}
static int play(vg_game *game) {
    DWORD owners[2];
    if (GetConsoleProcessList(owners, 2) == 1)
        FreeConsole();
    playing = game;
    SetProcessDPIAware();
    HINSTANCE inst = GetModuleHandleW(NULL);
    WNDCLASSW cls = {0};
    cls.lpfnWndProc = window_events;
    cls.hInstance = inst;
    cls.lpszClassName = L"VeyraPlayer";
    cls.hCursor = LoadCursorW(NULL, MAKEINTRESOURCEW(32512));
    if (!RegisterClassW(&cls))
        return 6;
    WCHAR title[512] = L"Veyra";
    MultiByteToWideChar(CP_UTF8, 0, GAME_TITLE, -1, title, 512);
    float s = fminf(1, fminf(GetSystemMetrics(SM_CXSCREEN) * .87f / W,
                             GetSystemMetrics(SM_CYSCREEN) * .84f / screenHeight));
    HWND hwnd = CreateWindowExW(0, cls.lpszClassName, title, WS_OVERLAPPEDWINDOW | WS_VISIBLE,
                                CW_USEDEFAULT, CW_USEDEFAULT, (int)(s * W), (int)(s * screenHeight),
                                NULL, NULL, inst, NULL);
    if (!hwnd)
        return 6;
    LARGE_INTEGER before, now, hz;
    QueryPerformanceFrequency(&hz);
    QueryPerformanceCounter(&before);
    while (!in.quit) {
        MSG message;
        while (PeekMessageW(&message, NULL, 0, 0, PM_REMOVE)) {
            TranslateMessage(&message);
            DispatchMessageW(&message);
        }
        if (in.quit)
            break;
        QueryPerformanceCounter(&now);
        double dt = (now.QuadPart - before.QuadPart) / (double)hz.QuadPart;
        before = now;
        if (!frame(game, dt))
            return 3;
        HDC dc = GetDC(hwnd);
        present(hwnd, dc);
        ReleaseDC(hwnd, dc);
        QueryPerformanceCounter(&now);
        double rest =
            (in.active ? 16.667 : 80) - (now.QuadPart - before.QuadPart) * 1000.0 / hz.QuadPart;
        if (rest > 1)
            Sleep((DWORD)rest);
    }
    return 0;
}
