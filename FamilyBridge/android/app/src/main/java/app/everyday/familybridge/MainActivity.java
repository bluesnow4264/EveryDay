package app.everyday.familybridge;

import android.app.Activity;
import android.os.Bundle;
import android.net.Uri;
import android.content.Intent;
import android.webkit.*;
import com.android.billingclient.api.*;
import java.util.*;
import java.io.*;
import org.json.JSONObject;

public final class MainActivity extends Activity {
 private static final String ROOT="https://appassets.androidplatform.net/", SKU="familybridge_plus";
 private WebView web;
 private BillingClient billing;
 private final Map<String,Purchase> pending=new HashMap<>();
 private boolean connecting;
 private void js(String code){web.post(()->{if(!isDestroyed()&&ROOT.equals(web.getUrl()))web.evaluateJavascript(code,null);});}
 private void alert(String message){js("notify("+JSONObject.quote(message)+")");}
 private boolean ok(BillingResult result){return result.getResponseCode()==BillingClient.BillingResponseCode.OK;}
 @Override public void onCreate(Bundle state){
  super.onCreate(state);captureGoogle(getIntent());
  web=new WebView(this);
  web.setOnApplyWindowInsetsListener((v,i)->{v.setPadding(i.getSystemWindowInsetLeft(),i.getSystemWindowInsetTop(),i.getSystemWindowInsetRight(),i.getSystemWindowInsetBottom());return i;});
  web.getSettings().setJavaScriptEnabled(true);
  web.getSettings().setDomStorageEnabled(true);
  web.getSettings().setAllowFileAccess(false);
  web.getSettings().setAllowContentAccess(false);
  web.setWebViewClient(new WebViewClient(){
   public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest req){return !ROOT.equals(req.getUrl().toString());}
   public WebResourceResponse shouldInterceptRequest(WebView v,WebResourceRequest req){
    String url=req.getUrl().toString();
    if(!req.isForMainFrame()&&url.startsWith("https://jsnkreisuvrieigfprnm.supabase.co/"))return null;
    if(url.startsWith(ROOT)){
     String path=url.substring(ROOT.length());
     if(path.isEmpty())path="index.html";
     if(Arrays.asList("index.html","client.js","supabase.js","config.js").contains(path))try{
      String policy="default-src 'none'; script-src 'self'; script-src-attr 'unsafe-inline'; style-src 'unsafe-inline'; connect-src https://jsnkreisuvrieigfprnm.supabase.co; img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-src 'none'";
      return new WebResourceResponse(path.endsWith(".js")?"application/javascript":"text/html","UTF-8",200,"OK",Collections.singletonMap("Content-Security-Policy",policy),getAssets().open(path));
     }catch(IOException ignored){}
    }
    return new WebResourceResponse("text/plain","UTF-8",404,"Missing",Collections.emptyMap(),new ByteArrayInputStream(new byte[0]));
   }
  });
  billing=BillingClient.newBuilder(this).enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())
   .setListener((r,p)->{if(ok(r)&&p!=null)receive(p);else alert(r.getResponseCode()==1?"Purchase canceled":"Google Play could not complete the purchase. Try Restore purchases.");}).build();
  web.addJavascriptInterface(new Bridge(),"FamilyPlay");
  setContentView(web);web.loadUrl(ROOT);
 }
 private void connect(Runnable action){
  if(billing.isReady()){action.run();return;}
  if(connecting){alert("Connecting to Play. Try again shortly.");return;}
  connecting=true;
  billing.startConnection(new BillingClientStateListener(){
   public void onBillingSetupFinished(BillingResult r){connecting=false;if(ok(r))action.run();else alert("Install through Google Play with a supported account to use billing.");}
   public void onBillingServiceDisconnected(){connecting=false;}
  });
 }
 private void confirmed(){getPreferences(MODE_PRIVATE).edit().remove("unconfirmed").apply();web.post(web::reload);}
 private void receive(List<Purchase> purchases){
  boolean found=false;
  for(Purchase p:purchases)if(p.getProducts().contains(SKU)){
   found=true;
   if(p.getPurchaseState()!=Purchase.PurchaseState.PURCHASED){alert("Payment pending. Restore after Google confirms payment.");continue;}
   getPreferences(MODE_PRIVATE).edit().putBoolean("unconfirmed",true).apply();String token=p.getPurchaseToken();pending.put(token,p);
   js("verifyPlay("+JSONObject.quote(token)+")");
  }
  if(!found)alert("No active FamilyBridge purchases on this Play account.");
 }
 private volatile String googleCode;
 private void captureGoogle(Intent intent){
  Uri uri=intent.getData();
  if(!Intent.ACTION_VIEW.equals(intent.getAction())||uri==null||!uri.isHierarchical()
    ||!"app.everyday.familybridge".equals(uri.getScheme())||!"auth".equals(uri.getEncodedAuthority())
    ||!"/callback".equals(uri.getEncodedPath()))return;
  long started=getPreferences(MODE_PRIVATE).getLong("oauthStarted",0);
  long age=System.currentTimeMillis()-started;
  if(started==0||age<0||age>900000)return;
  getPreferences(MODE_PRIVATE).edit().remove("oauthStarted").apply();
  String code=uri.getQueryParameter("code");
  googleCode=code!=null&&code.matches("[A-Za-z0-9_-]{16,256}")?code:"!";
 }
 @Override protected void onNewIntent(Intent intent){
  super.onNewIntent(intent);captureGoogle(intent);
  js("if(typeof finishGoogle==='function')finishGoogle()");
 }
 public class Bridge {
  @JavascriptInterface public void enableAlerts(){
   runOnUiThread(()->{
    if(android.os.Build.VERSION.SDK_INT>=33&&checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)!=android.content.pm.PackageManager.PERMISSION_GRANTED)
     requestPermissions(new String[]{android.Manifest.permission.POST_NOTIFICATIONS},42);
    else if(!getSystemService(android.app.NotificationManager.class).areNotificationsEnabled())alert("Allow FamilyBridge notifications in device settings.");
   });
  }
  @JavascriptInterface public void scheduleAlerts(String json){
   TaskAlert.schedule(MainActivity.this,json);
  }
  @JavascriptInterface public synchronized String takeGoogleCode(){
   String code=googleCode;googleCode=null;return code;
  }
  @JavascriptInterface public void openGoogle(String url){
   if(url==null||!url.startsWith("https://jsnkreisuvrieigfprnm.supabase.co/auth/v1/authorize?"))return;
   Uri u=Uri.parse(url);
   if(!"google".equals(u.getQueryParameter("provider"))||
      !"app.everyday.familybridge://auth/callback".equals(u.getQueryParameter("redirect_to"))||
      !"s256".equalsIgnoreCase(u.getQueryParameter("code_challenge_method"))||
      u.getQueryParameter("code_challenge")==null)return;
   runOnUiThread(()->{
    getPreferences(MODE_PRIVATE).edit().putLong("oauthStarted",System.currentTimeMillis()).apply();
    try{startActivity(new Intent(Intent.ACTION_VIEW,u).addCategory(Intent.CATEGORY_BROWSABLE));}
    catch(android.content.ActivityNotFoundException e){alert("Install a browser to continue with Google.");}
   });
  }
  @JavascriptInterface public void deletion(){runOnUiThread(()->{
   try{startActivity(new Intent(Intent.ACTION_SENDTO,Uri.parse("mailto:boxu00@gmail.com?subject=Delete%20FamilyBridge%20account")));}
   catch(Exception e){alert("Email boxu00@gmail.com to request deletion.");}
  });}
  @JavascriptInterface public void manage(){runOnUiThread(()->{
   try{startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse("https://play.google.com/store/account/subscriptions?sku="+SKU+"&package="+getPackageName())));}
   catch(Exception e){alert("Open Google Play to manage subscriptions.");}
  });}
  @JavascriptInterface public void resumeOrders(){
   if(getPreferences(MODE_PRIVATE).getBoolean("unconfirmed",false))restore();
  }
  @JavascriptInterface public void restore(){runOnUiThread(()->connect(()->billing.queryPurchasesAsync(QueryPurchasesParams.newBuilder().setProductType(BillingClient.ProductType.SUBS).build(),(r,list)->{if(ok(r))receive(list);else alert("Could not restore purchases.");})));}
  @JavascriptInterface public void acknowledge(String token){runOnUiThread(()->{
   Purchase p=pending.remove(token);
   if(p==null)return;
   if(p.isAcknowledged()){confirmed();return;}
   connect(()->billing.acknowledgePurchase(AcknowledgePurchaseParams.newBuilder().setPurchaseToken(token).build(),r->{if(ok(r))confirmed();else alert("Confirmation incomplete. Restore purchases now.");}));
  });}
  @JavascriptInterface public void buy(String plan,String account){
   if(!account.matches("[a-f0-9]{64}")||!("monthly".equals(plan)||"yearly".equals(plan)))return;
   runOnUiThread(()->connect(()->{
    QueryProductDetailsParams.Product item=QueryProductDetailsParams.Product.newBuilder().setProductId(SKU).setProductType(BillingClient.ProductType.SUBS).build();
    billing.queryProductDetailsAsync(QueryProductDetailsParams.newBuilder().setProductList(Collections.singletonList(item)).build(),(r,result)->{
     if(ok(r))for(ProductDetails d:result.getProductDetailsList()){
      if(d.getSubscriptionOfferDetails()==null)continue;
      for(ProductDetails.SubscriptionOfferDetails offer:d.getSubscriptionOfferDetails()){
       if(!plan.equals(offer.getBasePlanId())||offer.getOfferId()!=null)continue;
       BillingFlowParams.ProductDetailsParams params=BillingFlowParams.ProductDetailsParams.newBuilder().setProductDetails(d).setOfferToken(offer.getOfferToken()).build();
       runOnUiThread(()->{if(!ok(billing.launchBillingFlow(MainActivity.this,BillingFlowParams.newBuilder().setProductDetailsParamsList(Collections.singletonList(params)).setObfuscatedAccountId(account).build())))alert("Cannot start purchase. Try restoring purchases.");});
       return;
      }
     }
     alert("This plan is unavailable in Google Play.");
    });
   }));
  }
 }
 @Override public void onRequestPermissionsResult(int code,String[] names,int[] results){
  super.onRequestPermissionsResult(code,names,results);
  if(code==42&&(results.length==0||results[0]!=0))alert("Reminders are blocked. Enable notifications in device settings.");
 }
 @Override protected void onResume(){super.onResume();if(web!=null)js("if(typeof sync==='function'){sync();if(typeof identity!=='undefined'&&identity)FamilyPlay.resumeOrders()}");}
 @Override protected void onDestroy(){billing.endConnection();web.destroy();super.onDestroy();}
}
