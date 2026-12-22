package com.mwanga.app;

import android.content.ComponentName;
import android.content.Context;
import android.content.pm.PackageManager;
import android.util.Log;
import java.util.Calendar;

/**
 * Swaps the launcher icon for the festive season.
 *
 * From 1 December to 1 January (phone's local date) the Christmas alias, with the
 * Santa hat, is the one shown in the launcher; the rest of the year the normal one is.
 * Both aliases point to MainActivity and are declared in AndroidManifest.xml.
 */
final class SeasonalIcon {

    private static final String TAG = "SeasonalIcon";
    private static final String DEFAULT_ALIAS = "com.mwanga.app.LauncherDefault";
    private static final String CHRISTMAS_ALIAS = "com.mwanga.app.LauncherChristmas";

    private SeasonalIcon() {}

    /** True from 1 December to 1 January, both days included. */
    static boolean isChristmasSeason(Calendar date) {
        int month = date.get(Calendar.MONTH);
        int day = date.get(Calendar.DAY_OF_MONTH);
        return month == Calendar.DECEMBER || (month == Calendar.JANUARY && day == 1);
    }

    /**
     * Makes the launcher show the icon for today. Call it when the app goes to the
     * background: changing the launcher alias while the app is on screen can close it
     * on some phones.
     */
    static void apply(Context context) {
        try {
            boolean christmas = isChristmasSeason(Calendar.getInstance());
            String wanted = christmas ? CHRISTMAS_ALIAS : DEFAULT_ALIAS;
            String other = christmas ? DEFAULT_ALIAS : CHRISTMAS_ALIAS;
            PackageManager pm = context.getPackageManager();
            ComponentName wantedName = new ComponentName(context, wanted);
            ComponentName otherName = new ComponentName(context, other);
            if (isEnabled(pm, wantedName) && !isEnabled(pm, otherName)) {
                return;
            }
            // Turn the new icon on before the old one off, so there is always a launcher entry.
            pm.setComponentEnabledSetting(wantedName, PackageManager.COMPONENT_ENABLED_STATE_ENABLED, PackageManager.DONT_KILL_APP);
            pm.setComponentEnabledSetting(
                otherName,
                PackageManager.COMPONENT_ENABLED_STATE_DISABLED,
                PackageManager.DONT_KILL_APP
            );
        } catch (RuntimeException e) {
            Log.w(TAG, "Could not switch the seasonal icon", e);
        }
    }

    /** Resolves DEFAULT to the value declared in the manifest. */
    private static boolean isEnabled(PackageManager pm, ComponentName name) {
        int state = pm.getComponentEnabledSetting(name);
        if (state == PackageManager.COMPONENT_ENABLED_STATE_DEFAULT) {
            // The manifest turns the normal icon on and the Christmas one off.
            return DEFAULT_ALIAS.equals(name.getClassName());
        }
        return state == PackageManager.COMPONENT_ENABLED_STATE_ENABLED;
    }
}
