package com.marcusdhaynes.calliopen;
import android.app.Activity;
import android.content.*;
import android.net.Uri;
import android.os.*;
import android.webkit.*;
import java.io.*;
import java.util.*;

/** Held Java shell prototype. Preserve official Tauri Android's local origin
 * and default app profile. Never mix verified slot assets with factory assets.
 * External OAuth/user file export feature-equivalence remains a release gate. */
public final class MainActivity extends Activity {
  static final String ORIGIN="http://tauri.localhost";
  private static final int PICK=42;
  private WebView web;private SurUpdater sur;private ValueCallback<Uri[]> picker;
  private final Handler health=new Handler(Looper.getMainLooper());
  private volatile boolean servedIndex;
  static boolean local(Uri u){return u!=null&&"http".equals(u.getScheme())&&"tauri.localhost".equals(u.getHost())&&u.getUserInfo()==null&&(u.getPort()==-1||u.getPort()==80);}
  boolean localPage(){return web!=null&&web.getUrl()!=null&&local(Uri.parse(web.getUrl()));}
  @Override public void onCreate(Bundle b){
    super.onCreate(b);sur=new SurUpdater(this);sur.onBoot();
    web=new WebView(this);setContentView(web);
    WebSettings s=web.getSettings();s.setJavaScriptEnabled(true);s.setDomStorageEnabled(true);
    s.setAllowFileAccess(false);s.setAllowContentAccess(false);s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
    web.setWebChromeClient(new WebChromeClient(){
      @Override public boolean onShowFileChooser(WebView v,ValueCallback<Uri[]> cb,FileChooserParams args){
        if(!localPage()){cb.onReceiveValue(null);return true;}
        if(picker!=null)picker.onReceiveValue(null);picker=cb;
        try{startActivityForResult(args.createIntent(),PICK);return true;}
        catch(ActivityNotFoundException e){picker=null;cb.onReceiveValue(null);return true;}
      }
      @Override public void onPermissionRequest(PermissionRequest p){p.deny();}
    });
    web.setWebViewClient(new WebViewClient(){
      @Override public WebResourceResponse shouldInterceptRequest(WebView v,WebResourceRequest request){
        Uri uri=request.getUrl();if(!local(uri))return null;
        if(!"GET".equals(request.getMethod()))return denied();
        String path=uri.getPath();if(path==null||path.equals("/"))path="/index.html";
        if(!path.startsWith("/")||!SurAssetPolicy.path(path.substring(1)))return denied();
        String relative=path.substring(1);
        File slot=sur.activeSlot();
        try{
          if(slot!=null){
            File f=new File(slot,relative);
            if(!f.getCanonicalPath().startsWith(slot.getCanonicalPath()+File.separator)||!f.isFile())return denied();
            if(relative.equals("index.html"))servedIndex=true;
            return response(mime(path),new FileInputStream(f));
          }
          return response(mime(path),getAssets().open("www/"+relative));
        }catch(IOException e){return denied();}
      }
      @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r){
        if(local(r.getUrl()))return false;
        // Main-frame user links open in the platform browser; never expose a
        // native bridge to an untrusted provider page. Actual OAuth callback
        // must be separately qualified before any production migration.
        if(r.isForMainFrame()&&r.hasGesture()&&"https".equals(r.getUrl().getScheme())){
          try{startActivity(new Intent(Intent.ACTION_VIEW,r.getUrl()));}catch(ActivityNotFoundException ignored){}
        }
        return r.isForMainFrame();
      }
      @Override public void onPageFinished(WebView v,String url){
        if(url!=null&&local(Uri.parse(url))&&sur.provisional())scheduleHealth();
      }
    });
    // A native verified bundle owns its local assets. Do not run a stale web
    // service-worker cache, but do not delete WebView storage or cookies.
    ServiceWorkerController.getInstance().setServiceWorkerClient(new ServiceWorkerClient(){
      @Override public WebResourceResponse shouldInterceptRequest(WebResourceRequest r){
        return web==null?denied():web.getWebViewClient().shouldInterceptRequest(web,r);
      }
    });
    web.loadUrl(ORIGIN+"/index.html");sur.checkAsync();
  }
  void scheduleHealth(){
    health.postDelayed(()->{
      if(web==null||!sur.provisional()||isDestroyed())return;
      web.evaluateJavascript("(document.readyState!=='loading'&&document.querySelector('main textarea')!==null)",ok->{
        if(web==null||isDestroyed()||!sur.provisional())return;
        if(servedIndex&&"true".equals(ok))sur.healthOk();else{sur.rollback();web.stopLoading();recreate();}
      });
    },Math.min(sur.healthTimeoutMs(),8000));
  }
  @Override public void onResume(){super.onResume();if(web!=null)web.onResume();if(sur!=null)sur.checkAsync();}
  @Override public void onPause(){if(web!=null)web.onPause();super.onPause();}
  @Override public void onActivityResult(int q,int c,Intent data){super.onActivityResult(q,c,data);if(q==PICK&&picker!=null){picker.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(c,data));picker=null;}}
  @Override public void onDestroy(){health.removeCallbacksAndMessages(null);if(picker!=null){picker.onReceiveValue(null);picker=null;}if(web!=null){web.stopLoading();web.destroy();web=null;}super.onDestroy();}
  static WebResourceResponse denied(){return new WebResourceResponse("text/plain","utf-8",404,"Not Found",Collections.emptyMap(),new ByteArrayInputStream(new byte[0]));}
  static WebResourceResponse response(String mime,InputStream in){return new WebResourceResponse(mime,"utf-8",in);}
  static String mime(String p){
    String x=p.toLowerCase(Locale.ROOT);if(x.endsWith(".html"))return "text/html";if(x.endsWith(".js")||x.endsWith(".mjs"))return "text/javascript";if(x.endsWith(".css"))return "text/css";
    if(x.endsWith(".json"))return "application/json";if(x.endsWith(".wasm"))return "application/wasm";if(x.endsWith(".svg"))return "image/svg+xml";
    if(x.endsWith(".png"))return "image/png";if(x.endsWith(".jpg")||x.endsWith(".jpeg"))return "image/jpeg";if(x.endsWith(".webp"))return "image/webp";if(x.endsWith(".woff2"))return "font/woff2";
    return "application/octet-stream";
  }
}
