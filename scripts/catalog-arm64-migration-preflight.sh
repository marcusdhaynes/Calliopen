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
 adb shell am start -W -n "$(activity)"|grep -q 'Status: ok'
 for i in $(seq 1 15); do
  if adb shell dumpsys activity activities | grep -E 'mResumedActivity|topResumedActivity' | grep -Fq "$pkg"; then sleep 10; adb shell pidof "$pkg" | grep -Eq '[0-9]'; return 0; fi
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
marker="SyntheticCalliopenMigrationNote"
seed_editor(){
 ui_dump
 read -r x y < <(python3 - "$tmp/ui.xml" <<'PY'
import sys,xml.etree.ElementTree as ET,re
xs=[]
for n in ET.parse(sys.argv[1]).iter("node"):
 if n.get("class")!="android.widget.EditText" or n.get("password")=="true":continue
 p=list(map(int,re.findall(r"\d+",n.get("bounds",""))))
 if len(p)==4 and p[2]-p[0]>300 and p[3]-p[1]>140: xs.append(((p[2]-p[0])*(p[3]-p[1]),(p[0]+p[2])//2,(p[1]+p[3])//2))
if not xs:raise SystemExit("BLOCKED: visible local manuscript editor not identified")
xs.sort(reverse=True)
if len(xs)>1 and xs[0][0]==xs[1][0]:raise SystemExit("BLOCKED: ambiguous manuscript editor")
print(xs[0][1],xs[0][2])
PY
)
 adb shell input tap "$x" "$y"
 adb shell input text "$marker"
 sleep 4
 adb shell input keyevent KEYCODE_BACK
 ui_dump
 grep -Fq "$marker" "$tmp/ui.xml" || { echo "BLOCKED: typed synthetic manuscript not visibly established"; exit 3; }
}
verify_editor(){ ui_dump; grep -Fq "$marker" "$tmp/ui.xml" || { echo "BLOCKED: synthetic manuscript retention not visibly established"; exit 3; }; }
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
