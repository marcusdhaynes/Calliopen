#!/usr/bin/env bash
set -euo pipefail
# Public artifacts only; never run on an owner's actual device.
test "${RUNNER_ENVIRONMENT:-}" = github-hosted
adb wait-for-device
test "$(adb shell getprop ro.kernel.qemu | tr -d '\r')" = 1
test "$(adb shell getprop ro.build.version.sdk | tr -d '\r')" -ge 34
abi=$(adb shell getprop ro.product.cpu.abilist | tr -d '\r')
[[ ",$abi," == *,arm64-v8a,* ]] || { echo "BLOCKED: emulator does not advertise arm64-v8a ($abi)"; exit 2; }
pkg=com.marcusdhaynes.calliopen; repo=Calliopen; old=v0.1.60; new=v0.1.65; file=Calliopen-Android.apk; oldcode=1060; newcode=1065; oldsha=81df51f0a8dcfe73f4ead0fbbddbd999f24718429e3ced14b33f1a6b6d16d734; newsha=b3d7f7152946d114eda5eced308ab2f0898790452a425a6eec3f0793c51c0150;cert=4af43b84ce9fe454490b04b7fbc6ce50bff98b506da04e3f229af1104f57f463
test -z "$(adb shell pm list packages "$pkg" | tr -d '\r')"
tmp=$(mktemp -d)
trap 'rc=$?; if [ "$rc" != 0 ]; then adb exec-out screencap -p > "$tmp/fixture-failure.png" 2>/dev/null || true; if command -v tesseract >/dev/null; then tesseract "$tmp/fixture-failure.png" stdout 2>/dev/null || true; fi; fi; rm -rf "$tmp"; exit "$rc"' EXIT
sdk="${ANDROID_SDK_ROOT:-${ANDROID_HOME:?}}"
tools=$(find "$sdk/build-tools" -mindepth 1 -maxdepth 1 -type d | sort -V | tail -n1)
for n in old new; do
 tag="${!n}";sha_var="${n}sha";sha="${!sha_var}";code_var="${n}code";code="${!code_var}"
 curl -fsSL --proto '=https' --max-time 90 "https://github.com/marcusdhaynes/$repo/releases/download/$tag/$file" -o "$tmp/$n.apk"
 printf '%s  %s\n' "$sha" "$tmp/$n.apk"|sha256sum -c -
 "$tools/apksigner" verify --min-sdk-version 34 --max-sdk-version 36 --verbose --print-certs "$tmp/$n.apk" > "$tmp/$n.cert"
 grep -qi "certificate SHA-256 digest: $cert" "$tmp/$n.cert"
 "$tools/aapt" dump badging "$tmp/$n.apk" | grep "^package: name='$pkg' versionCode='$code'"
done
adb root
adb wait-for-device
test "$(adb shell id -u | tr -d '\r')" = 0
for table in iptables ip6tables; do
 adb shell "$table -w -I OUTPUT 1 ! -o lo -j REJECT"
 adb shell "$table -w -C OUTPUT ! -o lo -j REJECT"
done
adb shell svc wifi disable
adb shell svc data disable
adb shell wm size 1280x800
adb shell wm density 160
adb shell settings put system accelerometer_rotation 0
adb shell settings put system user_rotation 1
adb install "$tmp/old.apk"
install_info(){ adb shell dumpsys package "$pkg"|tr -d '\r'|sed -n 's/^ *firstInstallTime=//p'|head -1; }
activity(){ adb shell cmd package resolve-activity --brief "$pkg"|tr -d '\r'|tail -1; }
launch(){
 adb shell input keyevent KEYCODE_WAKEUP
 adb shell wm dismiss-keyguard || true
 # The disposable Google APIs emulator's Pixel Launcher ANR obscured the
 # signed app in prior runs; stop only the observed launcher package.
 home=$(adb shell cmd package resolve-activity --brief -a android.intent.action.MAIN -c android.intent.category.HOME | tr -d '\r' | tail -1)
 case "$home" in com.google.android.apps.nexuslauncher/*) adb shell am force-stop com.google.android.apps.nexuslauncher;; esac
 adb shell am start -W -n "$(activity)"|grep -q 'Status: ok'
 for i in $(seq 1 15); do
  if adb shell dumpsys activity activities | grep -E 'mResumedActivity|topResumedActivity' | grep -Fq "$pkg"; then
   sleep 8
   if ui_dump && grep -Fq "Pixel Launcher isn't responding" "$tmp/ui.xml"; then
    read -r x y < <(python3 - "$tmp/ui.xml" <<'PY'
import sys,re,xml.etree.ElementTree as ET
nodes=[n for n in ET.parse(sys.argv[1]).iter('node') if n.get('class')=='android.widget.Button' and n.get('text')=='Close app']
if len(nodes)!=1:raise SystemExit('Launcher ANR dismissal ambiguous')
a,b,c,d=map(int,re.findall(r'\d+',nodes[0].get('bounds','')))
print((a+c)//2,(b+d)//2)
PY
    ) || return 3
    adb shell input tap "$x" "$y"
    adb shell am force-stop com.google.android.apps.nexuslauncher
    adb shell am start -W -n "$(activity)"|grep -q "Status: ok"
    continue
   fi
   adb shell pidof "$pkg" | grep -Eq '[0-9]'
   return 0
  fi
  sleep 3
 done
 echo "BLOCKED: Calliopen not foreground"; return 3
}
ui_dump(){
 for i in $(seq 1 10); do
  adb shell rm -f /sdcard/calliopen-preflight.xml
  if adb shell uiautomator dump /sdcard/calliopen-preflight.xml >/dev/null 2>&1 && adb pull /sdcard/calliopen-preflight.xml "$tmp/ui.xml" >/dev/null 2>&1 && grep -q '<node ' "$tmp/ui.xml"; then return 0; fi
  sleep 3
 done
 echo "BLOCKED: UiAutomator root remained unavailable after foreground settling"; return 3
}
marker="Synthetic Calliopen Note 8624"
capture(){
 adb exec-out screencap -p > "$tmp/screen.png"
 tesseract "$tmp/screen.png" stdout --psm 11 2>/dev/null > "$tmp/visible.txt" || true
}
diagnose(){
 echo "Only synthetic offline fixture screen visible text:"
 cat "$tmp/visible.txt" || true
 if test -s "$tmp/ui.xml"; then python3 - "$tmp/ui.xml" <<'PY'
import sys,xml.etree.ElementTree as ET
for n in ET.parse(sys.argv[1]).iter('node'):
 if n.get('text') or n.get('content-desc') or n.get('class') in ('android.widget.EditText','android.webkit.WebView'):
  print(n.get('class'),n.get('bounds'),n.get('text','')[:100],n.get('content-desc','')[:100])
PY
 fi
}
verify_editor(){
 ui_dump || true
 capture
 if grep -Fq "$marker" "$tmp/ui.xml" 2>/dev/null; then return 0; fi
 if python3 - "$tmp/visible.txt" <<'PY'
import sys,re
s=re.sub(r'[^a-z0-9]','',open(sys.argv[1]).read().lower());raise SystemExit(0 if 'syntheticcalliopennote8624' in s else 1)
PY
 then return 0; fi
 diagnose
 echo "BLOCKED: synthetic manuscript retention not visibly established"; return 3
}
seed_editor(){
 ui_dump
 capture
 # The exact .60 source renders a guest Notebook/Outline writing desk with a
 # paper textarea. Prefer an actual accessible edit control. If WebView omits
 # it, accept only a source-confirmed visible paper color and independent OCR
 # brand/layout evidence, never a guessed screen coordinate.
 read -r x y < <(python3 - "$tmp/ui.xml" "$tmp/screen.png" "$tmp/visible.txt" <<'PY'
import sys,xml.etree.ElementTree as ET,re
from PIL import Image
xs=[]; tree=ET.parse(sys.argv[1]); text=open(sys.argv[3]).read().lower()
for n in tree.iter('node'):
 if n.get('class')!='android.widget.EditText' or n.get('password')=='true': continue
 p=list(map(int,re.findall(r'\d+',n.get('bounds',''))))
 if len(p)==4 and p[2]-p[0]>100 and p[3]-p[1]>80 and not any(k in (n.get('content-desc','')+' '+n.get('text','')).lower() for k in ['email','username','password','search','login']):
  xs.append(((p[2]-p[0])*(p[3]-p[1]),(p[0]+p[2])//2,(p[1]+p[3])//2))
xs.sort(reverse=True)
if xs and (len(xs)==1 or xs[0][0]>xs[1][0]): print(xs[0][1],xs[0][2]);raise SystemExit(0)
access=' '.join((n.get('text','')+' '+n.get('content-desc','')).lower() for n in tree.iter('node'))
if 'calliopen' not in (text+' '+access) or not any(k in text+' '+access for k in ('notebook','outline')):
 raise SystemExit('BLOCKED: actual guest writing desk not established')
im=Image.open(sys.argv[2]).convert('RGB'); w,h=im.size
# Exact light paper #fdfbf7; exclude top controls and page edges. Sample each
# candidate square to require a genuine broad uniform paper region.
pix=im.load(); candidates=[]
for y in range(int(h*.23),int(h*.70),24):
 for x in range(int(w*.25),int(w*.75),24):
  vals=[pix[i,j] for j in range(y-24,y+25,6) for i in range(x-24,x+25,6)]
  frac=sum(max(abs(r-253),abs(g-251),abs(b-247))<=12 for r,g,b in vals)/len(vals)
  if frac>.86:candidates.append((frac,-abs(x-w*.5)-abs(y-h*.36),x,y))
if not candidates:raise SystemExit('BLOCKED: visible writing paper not identified')
_,_,x,y=max(candidates);print(x,y)
PY
 ) || { diagnose; return 3; }
 adb shell input tap "$x" "$y"
 sleep 2
 adb shell input text 'Synthetic%sCalliopen%sNote%s8624'
 sleep 5
 verify_editor
}
first=$(install_info);test -n "$first"
launch
seed_editor
adb shell am force-stop "$pkg"
adb install -r "$tmp/new.apk"
test "$(install_info)" = "$first"
adb shell dumpsys package "$pkg" | grep -q "versionCode=$newcode"
launch
verify_editor
adb shell am force-stop "$pkg"
launch
verify_editor
echo "PASS public catalog APK upgrade with synthetic manuscript visibly retained on normal launch and force-stop/reopen. No real account, actual SUR candidate or production feed involved."
