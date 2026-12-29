package veyra.player;

import android.app.Activity;
import android.content.pm.ApplicationInfo;
import android.content.res.Configuration;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.RectF;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Bundle;
import android.text.TextUtils;
import android.util.AtomicFile;
import android.view.Choreographer;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowInsets;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONObject;

/** Offline native player. Android owns the clock, safe area and storage. */
public final class GameActivity extends Activity implements Choreographer.FrameCallback {
    private static final int PAPER=0xffeffbf2, SAGE=0xff8ce7c3, DIM=0xffb0c9c4, INK=0xff0a1c24;
    private static final int DARK=0xff17343e, WARM=0xffffd288;
    private NativeGame main, preview;
    private Bitmap bitmap;
    private JSONObject profile;
    private AtomicFile saved;
    private TextView title, status;
    private Button pause, restart, replay;
    private LinearLayout pad;
    private Surface surface;
    private boolean running, posted, testing, rotated;
    private int shownTick = -1;
    private long previous;
    private final int[] keyboard = new int[320];

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }
    private NativeGame game() { return preview == null ? main : preview; }
    private static byte[] read(InputStream input, int limit) throws IOException {
        try (InputStream stream = input; ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] line = new byte[16384];
            for (int n; (n = stream.read(line)) != -1; ) {
                if (n > limit - out.size()) throw new IOException("Game file is too large");
                out.write(line,0,n);
            }
            return out.toByteArray();
        }
    }
    private NativeGame createGame() throws IOException {
        return new NativeGame(read(getAssets().open("art.bin"),64 << 20),960,640,64L << 20);
    }

    @SuppressWarnings("deprecation")
    private static WindowInsets insets(View view, WindowInsets safe) {
        if (Build.VERSION.SDK_INT >= 30) {
            int mask = WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout()
                     | WindowInsets.Type.systemGestures();
            android.graphics.Insets edges=safe.getInsets(mask);
            view.setPadding(edges.left,edges.top,edges.right,edges.bottom);
            return WindowInsets.CONSUMED;
        }
        int left=safe.getSystemWindowInsetLeft(), right=safe.getSystemWindowInsetRight();
        int top=safe.getSystemWindowInsetTop(),bottom=safe.getSystemWindowInsetBottom();
        if (Build.VERSION.SDK_INT>=29) {
            android.graphics.Insets gestures=safe.getSystemGestureInsets();
            left=Math.max(left,gestures.left); right=Math.max(right,gestures.right);
            top=Math.max(top,gestures.top); bottom=Math.max(bottom,gestures.bottom);
        }
        view.setPadding(left,top,right,bottom);
        return safe.consumeSystemWindowInsets();
    }

    private TextView label(int size, int color, boolean strong) {
        TextView view=new TextView(this);
        view.setTextColor(color);
        view.setTextSize(size);
        view.setGravity(Gravity.CENTER_VERTICAL);
        view.setSingleLine(true);
        view.setEllipsize(TextUtils.TruncateAt.END);
        if (strong) view.setTypeface(Typeface.DEFAULT_BOLD);
        return view;
    }
    private Button button(String text, int background, int color) {
        Button b=new Button(this);
        b.setMinWidth(0); b.setMinimumWidth(0);
        b.setPadding(dp(6),0,dp(6),0);
        b.setTextSize(13); b.setAllCaps(false);
        b.setTypeface(Typeface.DEFAULT_BOLD);
        b.setTextColor(color);
        b.setText(text);
        GradientDrawable fill=new GradientDrawable();
        fill.setCornerRadius(dp(12));
        fill.setColor(background);
        b.setBackground(fill);
        return b;
    }
    private LinearLayout row() {
        LinearLayout row=new LinearLayout(this);
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.setMotionEventSplittingEnabled(true);
        return row;
    }
    private void addAction(LinearLayout row,Button b,int width) {
        LinearLayout.LayoutParams slot=new LinearLayout.LayoutParams(width>0?dp(width):0,dp(48),width>0?0:1);
        slot.setMargins(dp(2),dp(2),dp(2),dp(2));
        row.addView(b,slot);
    }

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        try {
            testing = (getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0
                      && getIntent().getBooleanExtra("veyra.verify",false);
            profile=new JSONObject(new String(read(getAssets().open("profile.json"),1048576), StandardCharsets.UTF_8));
            main=createGame();
            main.pause(true);
            saved=new AtomicFile(new File(getFilesDir(),"checkpoint.vgp"));
            if (!testing && saved.getBaseFile().exists()) {
                try { if (!main.restore(read(saved.openRead(),144052))) warn("Saved game is incompatible."); }
                catch (IOException ignored) { warn("Saved game could not be opened."); }
            }
            bitmap=Bitmap.createBitmap(main.width,main.height,Bitmap.Config.ARGB_8888);
            FrameLayout safe=new FrameLayout(this);
            safe.setBackgroundColor(INK);
            safe.setOnApplyWindowInsetsListener(GameActivity::insets);
            LinearLayout panel=new LinearLayout(this);
            panel.setOrientation(LinearLayout.VERTICAL);
            panel.setPadding(dp(8),dp(4),dp(8),dp(4));
            panel.setMotionEventSplittingEnabled(true);
            LinearLayout bar=row();
            title=label(19,PAPER,true);
            title.setText(profile.getString("name"));
            title.setPadding(dp(6),0,0,0);
            bar.addView(title,new LinearLayout.LayoutParams(0,dp(52),1));
            restart=button("Reset",DARK,PAPER);
            restart.setOnClickListener(v->reset());
            replay=button("Replay",DARK,WARM);
            replay.setOnClickListener(v->toggleReplay());
            if (main.recordedTicks==0) replay.setVisibility(View.GONE);
            pause=button("Play",SAGE,INK);
            pause.setOnClickListener(v->toggle());
            addAction(bar,restart,58); addAction(bar,replay,64); addAction(bar,pause,66);
            panel.addView(bar);
            status=label(13,DIM,false);
            status.setPadding(dp(6),0,dp(6),0);
            // A long objective may need a second line in portrait.
            status.setSingleLine(false);
            status.setMaxLines(2);
            status.setMinHeight(dp(26));
            panel.addView(status,new LinearLayout.LayoutParams(-1,LinearLayout.LayoutParams.WRAP_CONTENT));
            surface=new Surface();
            surface.setContentDescription(profile.optString("goal","Game"));
            panel.addView(surface,new LinearLayout.LayoutParams(-1,0,1));
            pad=new LinearLayout(this);
            pad.setMotionEventSplittingEnabled(true);
            pad.setOrientation(LinearLayout.VERTICAL);
            panel.addView(pad);
            safe.addView(panel,new FrameLayout.LayoutParams(-1,-1));
            setContentView(safe);
            safe.addOnLayoutChangeListener((v,l,t,r,b,ol,ot,or,ob)->{
                if (r-l!=or-ol || b-t!=ob-ot) configure(r-l,b-t);
            });
            if (Build.VERSION.SDK_INT>=33)
                getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                    android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT,this::back);
            render(true);
            if (testing) verify();
        } catch (Exception | LinkageError failure) {
            if (main!=null) main.close();
            main=null;
            TextView message=label(17,PAPER,true);
            message.setSingleLine(false);
            message.setPadding(dp(28),dp(30),dp(28),dp(30));
            message.setBackgroundColor(INK);
            message.setText("Cannot open this game. Check its native library and bundled artwork.");
            setContentView(message);
        }
    }

    private void configure(int width,int height) {
        if (main==null) return;
        rotated="rotate".equals(profile.optString("portrait")) && width<height;
        game().clear();
        java.util.Arrays.fill(keyboard,0);
        pad.removeAllViews();
        JSONArray actions=profile.optJSONArray("actions");
        if (actions==null) return;
        int n=0, columns=Math.max(2,Math.min(5,(width-dp(16))/dp(56)));
        LinearLayout line=null;
        for(int i=0;i<actions.length();i++){
            JSONObject action=actions.optJSONObject(i);
            String kind=action.optString("touch","none");
            if ("none".equals(kind)) continue;
            if(n++%columns==0){line=row();pad.addView(line,new LinearLayout.LayoutParams(-1,dp(52)));}
            String text=action.optString("label","Action");
            if(rotated) {
                if("left".equals(kind)) text="Up";
                if("right".equals(kind)) text="Down";
                if("up".equals(kind)) text="Right";
                if("down".equals(kind)) text="Left";
            }
            final int actionId=action.optInt("index",i);
            final int controlId=1000+actionId;
            Button b=button(text,"button".equals(kind)?WARM:DARK,"button".equals(kind)?INK:PAPER);
            b.setOnTouchListener((v,event)->{
                if (!interactive()) return true;
                switch(event.getActionMasked()){
                    case MotionEvent.ACTION_DOWN:
                        if(main.contact(controlId,actionId,NativeGame.DOWN,0,0)) v.setAlpha(.65f);
                        break;
                    case MotionEvent.ACTION_UP:
                    case MotionEvent.ACTION_CANCEL:
                        main.contact(controlId,actionId,event.getActionMasked()==MotionEvent.ACTION_UP?
                            NativeGame.UP:NativeGame.CANCEL,0,0);
                        v.setAlpha(1);
                        break;
                    default:break;
                }
                return true;
            });
            // A switch-access or keyboard activation is a complete tap.
            b.setOnClickListener(v->{
                if(interactive()&&main.contact(controlId,actionId,NativeGame.DOWN,0,0))
                    main.contact(controlId,actionId,NativeGame.UP,0,0);
            });
            addAction(line,b,0);
        }
        surface.invalidate();
    }

    private final class Surface extends View {
        private final Paint brush=new Paint(Paint.FILTER_BITMAP_FLAG);
        private final RectF rect=new RectF();
        private final RectF turned=new RectF();
        Surface(){super(GameActivity.this);setClickable(true);}
        @Override public boolean performClick(){super.performClick();if(game().paused())toggle();return true;}
        @Override protected void onDraw(Canvas c) {
            super.onDraw(c);
            if (bitmap==null) return;
            int w=getWidth(), h=getHeight();
            int x=rotated?bitmap.getHeight():bitmap.getWidth();
            int y=rotated?bitmap.getWidth():bitmap.getHeight();
            float k=Math.min((float)w/x,(float)h/y);
            rect.set((w-k*x)/2,(h-k*y)/2,(w+k*x)/2,(h+k*y)/2);
            if(rotated){
                c.save();
                c.translate(rect.right,rect.top);
                c.rotate(90);
                turned.set(0,0,rect.height(),rect.width());
                c.drawBitmap(bitmap,null,turned,brush);
                c.restore();
            }else c.drawBitmap(bitmap,null,rect,brush);
        }
        private void contact(MotionEvent event,int i,int phase){
            if(rect.isEmpty())return;
            float x=event.getX(i), y=event.getY(i);
            if(phase==NativeGame.DOWN&&!rect.contains(x,y)) return;
            double u=Math.max(0,Math.min(1,(x-rect.left)/rect.width()));
            double v=Math.max(0,Math.min(1,(y-rect.top)/rect.height()));
            main.contact(event.getPointerId(i),NativeGame.SURFACE,phase,rotated?v:u,rotated?1-u:v);
        }
        @Override public boolean onTouchEvent(MotionEvent event) {
            int phase=event.getActionMasked();
            if(game().paused()){
                if(phase==MotionEvent.ACTION_UP)performClick();
                return true;
            }
            if(!interactive())return true;
            switch(phase){
                case MotionEvent.ACTION_DOWN:
                case MotionEvent.ACTION_POINTER_DOWN:
                    contact(event,event.getActionIndex(),NativeGame.DOWN);break;
                case MotionEvent.ACTION_UP:
                case MotionEvent.ACTION_POINTER_UP:
                    contact(event,event.getActionIndex(),NativeGame.UP);break;
                case MotionEvent.ACTION_MOVE:
                case MotionEvent.ACTION_CANCEL:
                    for(int i=0;i<event.getPointerCount();i++)
                        contact(event,i,phase==MotionEvent.ACTION_MOVE?NativeGame.MOVE:NativeGame.CANCEL);
                    break;
                default:break;
            }
            return true;
        }
    }

    private boolean interactive() {
        return main!=null && preview==null && !main.paused() && main.result()==0;
    }
    private boolean ended(){
        return game().result()!=0 || (preview!=null && preview.tick()>=preview.recordedTicks);
    }
    private void schedule(){
        if(running && !posted && main!=null && !game().paused() && !ended()){
            posted=true;
            Choreographer.getInstance().postFrameCallback(this);
        }
    }
    @Override public void doFrame(long now){
        posted=false;
        if(!running||main==null||game().paused()||ended())return;
        try{
            if(previous!=0)game().advance(Math.max(0,now-previous));
            previous=now;
            render(false);
            schedule();
        }catch(IllegalStateException failure){
            game().pause(true);
            status.setText("Simulation stopped. Reset to try again.");
        }
    }
    private void render(boolean force){
        NativeGame g=game();
        g.read(false);
        int tick=g.tick();
        if(force || tick!=shownTick){
            g.read(true);
            bitmap.setPixels(g.pixels,0,g.width,0,0,g.width,g.height);
            surface.invalidate();
        }
        if(force||ended()||tick/12!=shownTick/12){
            pause.setText(ended()?"Again":g.paused()?"Play":"Pause");
            replay.setText(preview!=null?"Back":"Replay");
            String phase=preview!=null?(ended()?(g.verify()?"Replay verified":"Replay changed"):"Replay")
                :g.result()==1?"You won":g.result()==2?"Try again":g.paused()?"Ready":"Playing";
            if(g.paused()&&!ended()){
                status.setText(phase+"   ·   "+profile.optString("goal"));
            }else{
                StringBuilder details=new StringBuilder(phase);
                JSONArray meters=profile.optJSONArray("observations");
                int shown=0;
                for(int i=0;meters!=null&&i<meters.length()&&i<g.values.length&&shown<2;i++){
                    JSONObject meter=meters.optJSONObject(i);
                    if(meter.optBoolean("hidden"))continue;
                    int digits=Math.min(3,Math.max(0,meter.optInt("digits")));
                    details.append("    ·    ").append(meter.optString("label","Score")).append(' ')
                           .append(String.format(Locale.US,"%."+digits+"f",g.values[i]))
                           .append(meter.optString("unit"));
                    shown++;
                }
                status.setText(details);
            }
        }
        shownTick=tick;
    }
    private void setPaused(boolean value) {
        game().pause(value);
        previous=0;
        java.util.Arrays.fill(keyboard,0);
        if(value) for(int i=0;i<pad.getChildCount();i++) {
            LinearLayout line=(LinearLayout)pad.getChildAt(i);
            for(int j=0;j<line.getChildCount();j++)line.getChildAt(j).setAlpha(1);
        }
        render(true);
        schedule();
    }
    private void toggle() {
        if (ended()) reset();
        else setPaused(!game().paused());
    }
    private void reset(){
        if(preview!=null)preview.replay();
        else{
            main.reset();
            if(!testing)saved.delete();
        }
        setPaused(false);
    }
    private void toggleReplay(){
        if(preview!=null){
            preview.close();
            preview=null;
            setPaused(true);
            return;
        }
        setPaused(true);
        try{
            preview=createGame();
            preview.replay();
            setPaused(false);
        }catch(IOException|IllegalStateException failure){
            if(preview!=null)preview.close();
            preview=null;
            warn("Replay unavailable.");
        }
    }
    private void warn(String text) {
        Toast.makeText(this,text,Toast.LENGTH_SHORT).show();
    }
    private void persist(){
        if(testing||main==null)return;
        byte[] bytes=main.save();
        if(bytes==null){warn("The session is too long to save.");return;}
        FileOutputStream out=null;
        try{
            out=saved.startWrite();
            out.write(bytes);
            saved.finishWrite(out);
        }catch(IOException failure){
            if(out!=null)saved.failWrite(out);
            warn("Game could not be saved.");
        }
    }
    private String binding(int code) {
        switch (code) {
        case KeyEvent.KEYCODE_DPAD_LEFT: return rotated ? "ArrowDown" : "ArrowLeft";
        case KeyEvent.KEYCODE_DPAD_RIGHT: return rotated ? "ArrowUp" : "ArrowRight";
        case KeyEvent.KEYCODE_DPAD_UP: return rotated ? "ArrowLeft" : "ArrowUp";
        case KeyEvent.KEYCODE_DPAD_DOWN: return rotated ? "ArrowRight" : "ArrowDown";
        case KeyEvent.KEYCODE_SPACE:
        case KeyEvent.KEYCODE_BUTTON_A: return "Space";
        case KeyEvent.KEYCODE_ENTER:
        case KeyEvent.KEYCODE_BUTTON_X: return "Enter";
        case KeyEvent.KEYCODE_SHIFT_LEFT: return "ShiftLeft";
        case KeyEvent.KEYCODE_SHIFT_RIGHT: return "ShiftRight";
        case KeyEvent.KEYCODE_TAB: return "Tab";
        default:
            if (code>=KeyEvent.KEYCODE_A&&code<=KeyEvent.KEYCODE_Z)
                return "Key"+(char)('A'+code-KeyEvent.KEYCODE_A);
            if (code>=KeyEvent.KEYCODE_0&&code<=KeyEvent.KEYCODE_9)
                return "Digit"+(char)('0'+code-KeyEvent.KEYCODE_0);
            return "";
        }
    }
    private boolean key(int code,boolean down) {
        if (!interactive() || code<0 || code>=keyboard.length) return false;
        String id=binding(code);
        if(id.isEmpty())return false;
        int bits=0;
        JSONArray actions=profile.optJSONArray("actions");
        for(int i=0;actions!=null && i<actions.length();i++){
            JSONArray keys=actions.optJSONObject(i).optJSONArray("keys");
            for(int j=0;keys!=null&&j<keys.length();j++)
                if(id.equals(keys.optString(j)))bits|=1<<i;
        }
        if(bits==0&&keyboard[code]==0)return false;
        keyboard[code]=down?bits:0;
        int held=0;
        for(int mask:keyboard)held|=mask;
        return main.buttons(held);
    }
    @Override public boolean onKeyDown(int code,KeyEvent event){
        if(main!=null && (code==KeyEvent.KEYCODE_BUTTON_START||code==KeyEvent.KEYCODE_ESCAPE)){
            if(event.getRepeatCount()==0) toggle();
            return true;
        }
        return key(code,true)||super.onKeyDown(code,event);
    }
    @Override public boolean onKeyUp(int code,KeyEvent event){
        return key(code,false)||super.onKeyUp(code,event);
    }
    @Override public void onWindowFocusChanged(boolean focus){
        super.onWindowFocusChanged(focus);
        if(!focus&&main!=null) {
            java.util.Arrays.fill(keyboard,0);
            game().clear();
            previous=0;
        }
    }
    private void back(){
        if(main==null)finish();
        else if(preview!=null)toggleReplay();
        else if(!main.paused()&&!ended())setPaused(true);
        else finishAfterTransition();
    }
    @Override public void onBackPressed(){back();}
    @Override public void onConfigurationChanged(Configuration config){
        super.onConfigurationChanged(config);
        if(main!=null) { game().clear(); previous=0; }
    }
    @Override protected void onResume(){
        super.onResume();
        running=true;
        previous=0;
        schedule();
    }
    @Override protected void onPause(){
        running=false;
        if(posted)Choreographer.getInstance().removeFrameCallback(this);
        posted=false;
        if(main!=null){ setPaused(true); persist(); }
        super.onPause();
    }
    @Override protected void onDestroy(){
        if(preview!=null)preview.close();
        if(main!=null)main.close();
        main=preview=null;
        super.onDestroy();
    }
    private void verify() throws Exception {
        if(main.recordedTicks==0) return;
        main.replay();
        for(int i=0;i<36002&&main.tick()<main.recordedTicks&&main.result()==0;i++){
            main.advance(100000000);
            main.read(false);
        }
        main.pause(true);
        render(true);
        int signature=0x811c9dc5;
        for(int pixel:main.pixels) signature=(signature^pixel)*16777619;
        JSONObject report=new JSONObject();
        report.put("tick",main.tick());report.put("match",main.verify());
        report.put("result",main.result());report.put("frame",String.format(Locale.US,"%08x",signature));
        try(FileOutputStream file=openFileOutput("verify.json",MODE_PRIVATE)){
            file.write(report.toString().getBytes(StandardCharsets.UTF_8));
        }
    }
}
