// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Marks the native platform on the root before the first layout and asks the Android shell for its insets so the header does not jump after hydration

export const NATIVE_PLATFORM_SCRIPT = "try{var c=window.Capacitor;if(c&&c.isNativePlatform&&c.isNativePlatform()){var p=c.getPlatform();document.documentElement.dataset.nativePlatform=p;if(p==='android'&&c.nativePromise){c.nativePromise('Immersive','insets').then(function(i){var s=document.documentElement.style;['top','right','bottom','left'].forEach(function(k){s.setProperty('--safe-area-'+k,i[k]+'px')})}).catch(function(){})}}}catch(e){}"
