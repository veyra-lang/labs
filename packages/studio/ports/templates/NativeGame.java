package veyra.player;

/** One Java owner per Veyra simulation. Call close when the view is destroyed. */
public final class NativeGame implements AutoCloseable {
    static { System.loadLibrary("veyra_game"); }

    public static final int DOWN = 0, MOVE = 1, UP = 2, CANCEL = 3, SURFACE = -1;
    public final int width, height, hz, recordedTicks;
    public final int[] pixels;
    public final double[] values;
    private final int[] state = new int[5];
    private long handle;
    private boolean paused;

    public NativeGame(byte[] art, int maxWidth, int maxHeight, long limit) {
        int[] info = new int[5];
        handle = nCreate(art, maxWidth, maxHeight, limit, info);
        if (handle == 0) throw new IllegalStateException("Cannot create the game");
        boolean ok = false;
        try {
            width = info[0];
            height = info[1];
            hz = info[2];
            recordedTicks = info[3];
            values = new double[info[4]];
            pixels = new int[Math.multiplyExact(width, height)];
            read(true);
            ok = true;
        } finally {
            if (!ok) close();
        }
    }

    private long id() {
        if (handle == 0) throw new IllegalStateException("Game is closed");
        return handle;
    }
    private void require(int status) {
        if (status != 0) throw new IllegalStateException("Game error " + status);
    }
    public synchronized void read(boolean paint) {
        require(nFrame(id(), state, values, paint ? pixels : null));
    }
    public synchronized int tick() { return state[0]; }
    public synchronized int result() { return state[1]; }
    public synchronized int eventCount() { return state[4]; }
    public synchronized boolean paused() { return paused; }
    public synchronized void advance(long elapsedNanos) {
        require(nControl(id(), 0, elapsedNanos));
    }
    public synchronized void pause(boolean enabled) {
        require(nControl(id(), 1, enabled ? 1 : 0));
        paused = enabled;
    }
    public synchronized void reset() {
        require(nControl(id(), 2, 0));
        paused = false;
        read(true);
    }
    public synchronized boolean buttons(int mask) { return nControl(id(), 3, mask) == 0; }
    public synchronized void replay() {
        require(nControl(id(), 4, 0));
        paused = false;
        read(true);
    }
    public synchronized boolean verify() { return nControl(id(), 5, 0) == 0; }
    public synchronized void clear() { require(nControl(id(), 6, 0)); }
    public synchronized void step(int packed) { require(nControl(id(), 7, packed)); }
    public synchronized boolean contact(int contact, int action, int phase, double u, double v) {
        return nContact(id(), contact, action, phase, u, v) == 0;
    }
    public synchronized byte[] save() { return nSave(id()); }
    public synchronized boolean restore(byte[] input) {
        if (nRestore(id(), input) != 0) return false;
        paused = true;
        read(true);
        return true;
    }
    @Override public synchronized void close() {
        if (handle != 0) {
            nFree(handle);
            handle = 0;
        }
    }
    private static native long nCreate(byte[] art, int width, int height, long budget, int[] info);
    private static native int nControl(long game, int operation, long value);
    private static native int nContact(long game, int id, int action, int phase, double u, double v);
    private static native int nFrame(long game, int[] state, double[] values, int[] pixels);
    private static native byte[] nSave(long game);
    private static native int nRestore(long game, byte[] input);
    private static native void nFree(long game);
}
