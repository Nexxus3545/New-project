package com.tmccopino.mwos.web;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;

public final class PortalActivity extends Activity {
    private static final Uri PORTAL = Uri.parse("https://tmc-copino-mwos.vercel.app/dashboard");

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        Intent portal = new Intent(Intent.ACTION_VIEW, PORTAL);
        portal.addCategory(Intent.CATEGORY_BROWSABLE);
        Bundle options = new Bundle();
        // The browser owns sign-in, cookies, camera permissions and TLS.
        options.putBinder("android.support.customtabs.extra.SESSION", null);
        portal.putExtras(options);
        portal.putExtra("android.support.customtabs.extra.TOOLBAR_COLOR", 0xff9b3d5e);
        try {
            startActivity(portal);
            finish();
        } catch (ActivityNotFoundException unavailable) {
            new AlertDialog.Builder(this)
                .setTitle("A browser is needed")
                .setMessage("Enable an HTTPS browser on this device, then open MWOS Web again.")
                .setPositiveButton(android.R.string.ok, (dialog, button) -> finish())
                .setOnCancelListener(dialog -> finish())
                .show();
        }
    }
}
