package app.benchroom.twa;

import android.app.Activity;
import android.content.ComponentName;
import android.content.Intent;
import android.content.ServiceConnection;
import android.content.pm.ResolveInfo;
import android.net.Uri;
import android.os.Binder;
import android.os.Bundle;
import android.os.IBinder;
import android.os.Parcel;
import android.os.RemoteException;
import java.util.ArrayList;
import java.util.List;

/**
 * Opens the web app full screen in the phone's browser, as a Trusted Web Activity. The browser checks that the site
 * names this app (/.well-known/assetlinks.json) and then drops its address bar. This is what androidx.browser does,
 * written out so that the app needs no library.
 */
public class Launcher extends Activity {
    private static final String HOME = "https://open-benchroom.pages.dev/";
    private static final String SERVICE = "android.support.customtabs.action.CustomTabsService";
    private static final String EXTRA = "android.support.customtabs.extra.";

    private ServiceConnection connection;
    private boolean opened, left;

    /** The browser talks back through this. Nothing it says is needed. */
    private final Binder callback = new Binder() {
        @Override
        protected boolean onTransact(int code, Parcel data, Parcel reply, int flags) throws RemoteException {
            if (code == INTERFACE_TRANSACTION) {
                if (reply != null) reply.writeString("android.support.customtabs.ICustomTabsCallback");
                return true;
            }
            if (reply != null) reply.writeNoException();
            return true;
        }
    };

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        if (saved != null) { finish(); return; }
        String browser = browser();
        if (browser == null) { open(null, false); return; } // an ordinary tab, in whatever there is
        connection = new ServiceConnection() {
            @Override
            public void onServiceConnected(ComponentName name, IBinder service) { if (!opened) open(browser, newSession(service)); }

            @Override
            public void onServiceDisconnected(ComponentName name) { }
        };
        if (!bindService(new Intent(SERVICE).setPackage(browser), connection, BIND_AUTO_CREATE)) open(browser, false);
    }

    /** A browser that can do this: the usual one if it can, else Chrome, else any that can. */
    private String browser() {
        List<String> able = new ArrayList<>();
        for (ResolveInfo found : getPackageManager().queryIntentServices(new Intent(SERVICE), 0)) able.add(found.serviceInfo.packageName);
        ResolveInfo usual = getPackageManager().resolveActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("http://")), 0);
        if (usual != null && able.contains(usual.activityInfo.packageName)) return usual.activityInfo.packageName;
        if (able.contains("com.android.chrome")) return "com.android.chrome";
        return able.isEmpty() ? null : able.get(0);
    }

    /** ICustomTabsService.newSession, whose AIDL id is 2. */
    private boolean newSession(IBinder service) {
        Parcel data = Parcel.obtain(), reply = Parcel.obtain();
        try {
            data.writeInterfaceToken("android.support.customtabs.ICustomTabsService");
            data.writeStrongBinder(callback);
            service.transact(IBinder.FIRST_CALL_TRANSACTION + 2, data, reply, 0);
            reply.readException();
            return reply.readInt() != 0;
        } catch (Exception e) {
            return false;
        } finally {
            data.recycle();
            reply.recycle();
        }
    }

    private void open(String browser, boolean trusted) {
        opened = true;
        Uri asked = getIntent().getData();
        Uri url = asked != null && "open-benchroom.pages.dev".equals(asked.getHost()) ? asked : Uri.parse(HOME);
        Intent view = new Intent(Intent.ACTION_VIEW, url);
        if (browser != null) view.setPackage(browser);
        if (trusted) {
            Bundle extras = new Bundle();
            extras.putBinder(EXTRA + "SESSION", callback);
            view.putExtras(extras);
            view.putExtra(EXTRA + "LAUNCH_AS_TRUSTED_WEB_ACTIVITY", true);
            view.putExtra(EXTRA + "TOOLBAR_COLOR", 0xFFEDEDEF);
        }
        try { startActivity(view); } catch (Exception e) { finish(); }
    }

    // This screen waits behind the browser, keeping the connection open; coming back to it means the app was left.
    @Override
    protected void onStop() { super.onStop(); if (opened) left = true; }

    @Override
    protected void onRestart() { super.onRestart(); if (left) finish(); }

    @Override
    protected void onDestroy() {
        if (connection != null) try { unbindService(connection); } catch (IllegalArgumentException ignored) { }
        super.onDestroy();
    }
}
