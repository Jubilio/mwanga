package com.mwanga.app;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(MoneySmsPlugin.class);
        registerPlugin(QuickActionsPlugin.class);
        super.onCreate(savedInstanceState);
    }

    @Override
    public void onStop() {
        super.onStop();
        // Christmas icon from 1 December to 1 January; switched only once the app is in the background.
        SeasonalIcon.apply(this);
    }
}
