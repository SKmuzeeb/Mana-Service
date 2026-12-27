package com.manaservices.shell;

import com.facebook.react.ReactPackage;
import com.facebook.react.bridge.NativeModule;
import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.uimanager.ViewManager;
import java.util.List;

public class PhonePackage implements ReactPackage {
    @Override public List<NativeModule> createNativeModules(ReactApplicationContext c) { return List.of(new PhoneModule(c)); }
    @Override public List<ViewManager> createViewManagers(ReactApplicationContext c) { return List.of(); }
}
