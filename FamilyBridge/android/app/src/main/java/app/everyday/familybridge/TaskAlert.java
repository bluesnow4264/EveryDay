package app.everyday.familybridge;

import android.app.*;
import android.content.*;
import android.os.Build;
import org.json.JSONArray;

public final class TaskAlert extends BroadcastReceiver {
 private static final String CHANNEL="schedule";
 private static PendingIntent alarm(Context ctx,int id,String message){
  Intent intent=new Intent(ctx,TaskAlert.class).putExtra("message",message).putExtra("id",id);
  return PendingIntent.getBroadcast(ctx,id,intent,PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
 }
 static void schedule(Context ctx,String json){
  try{
   AlarmManager manager=ctx.getSystemService(AlarmManager.class);
   SharedPreferences store=ctx.getSharedPreferences("alerts",Context.MODE_PRIVATE);
   JSONArray rows=new JSONArray(json);
   String prior=store.getString("plan","[]");
   if(prior.equals(json)&&store.getLong("boot",0)==android.provider.Settings.Global.getInt(ctx.getContentResolver(),"boot_count",-1))return;
   int previous=new JSONArray(prior).length();
   for(int i=0;i<previous;i++)manager.cancel(alarm(ctx,i,""));
   for(int i=0;i<Math.min(100,rows.length());i++){
    JSONArray row=rows.getJSONArray(i);
    long time=row.getLong(0);
    if(time>System.currentTimeMillis())manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,time,alarm(ctx,i,row.getString(1)));
   }
   store.edit().putString("plan",json).putLong("boot",android.provider.Settings.Global.getInt(ctx.getContentResolver(),"boot_count",-1)).apply();
  }catch(Exception e){throw new IllegalStateException("Could not schedule reminders");}
 }
 @Override public void onReceive(Context ctx,Intent intent){
  NotificationManager nm=ctx.getSystemService(NotificationManager.class);
  if(!nm.areNotificationsEnabled())return;
  nm.createNotificationChannel(new NotificationChannel(CHANNEL,"Task reminders",NotificationManager.IMPORTANCE_DEFAULT));
  PendingIntent open=PendingIntent.getActivity(ctx,0,new Intent(ctx,MainActivity.class).setAction(Intent.ACTION_MAIN),PendingIntent.FLAG_IMMUTABLE);
  Notification n=new Notification.Builder(ctx,CHANNEL).setSmallIcon(android.R.drawable.ic_popup_reminder)
   .setContentTitle("FamilyBridge").setContentText(intent.getStringExtra("message")+". Open your schedule to check.")
   .setVisibility(Notification.VISIBILITY_PRIVATE).setAutoCancel(true).setContentIntent(open).build();
  nm.notify(intent.getIntExtra("id",0),n);
 }
}
