# WiFi Manager (luci-app-wifimgr)

[简体中文](README.md) | English

A general-purpose WiFi management plugin for OpenWrt / LuCI: manage wireless networks, clients, radio parameters, multi-link (MLO / WiFi 7) configuration and diagnostics in one place. The frontend is written in LuCI JavaScript; the backend uses rpcd to call `uci`, `ubus`, `iw`, `hostapd_cli`, `wpa_cli` and other system tools. No extra runtime is required and it is not tied to a specific board or wireless chip.

The page lives under **Network → WiFi Manager** (`admin/network/wifimgr`) and has five tabs: **Networks**, **Clients**, **Radios**, **Diagnostics** and **Link Policy**.

## Installation

### From Releases

1. Open the [Releases](https://github.com/Arthur97172/luci-app-wifimgr/releases) page and download the package for your release.
2. Upload it to the router (for example to `/tmp`) and install:

   **OpenWrt 24.10 and earlier (opkg)**

   ```sh
   opkg install /tmp/luci-app-wifimgr_*.ipk

   # Optional Simplified Chinese language pack:
   opkg install /tmp/luci-i18n-wifimgr-zh-cn_*.ipk
   ```

   **OpenWrt 25.12+ (apk)**

   ```sh
   apk add --allow-untrusted /tmp/luci-app-wifimgr-*.apk

   # Optional Simplified Chinese language pack:
   apk add --allow-untrusted /tmp/luci-i18n-wifimgr-zh-cn-*.apk
   ```

3. Reload LuCI; the entry appears under **Network → WiFi Manager**.

> Without the language pack the interface is in English. The language follows LuCI: English when LuCI is in English, Simplified Chinese when LuCI is in Simplified Chinese. The package is architecture `all`, so the same build works on ARM, x86 and MIPS.

### From source

```sh
cd openwrt
./scripts/feeds update -a
./scripts/feeds install -a
git clone https://github.com/Arthur97172/luci-app-wifimgr.git package/luci-app-wifimgr
make menuconfig     # LuCI → Applications → luci-app-wifimgr
make package/luci-app-wifimgr/compile V=s
```

The package is written to `bin/packages/<arch>/base/`, together with the `luci-i18n-wifimgr-zh-cn` language package.

### Uninstall

```sh
opkg remove luci-app-wifimgr    # OpenWrt 24.10 and earlier
apk del luci-app-wifimgr        # OpenWrt 25.12+
```

## Features

### Networks

- Lists every wireless interface (AP, MLO AP, Station / MLO STA, WDS, relayd, Repeater) with SSID, band, state and client count.
- Expanding an interface shows connection details, IP address, signal history, per-link (WiFi 7) status, TX/RX rates and noise floor, with quick Edit and Remove actions.
- Wizard-based creation:
  - **Access point**: radio, SSID, password, encryption, channel / width, network, client isolation, hidden SSID, WDS and max clients.
  - **MLO access point (WiFi 7)**: multi-band link selection, automatic WPA3, per-link channel and width, disable EML.
  - **Station**: legacy or MLO uplink, nearby network scan, IP mode, BSSID lock, encryption and WDS.
  - **WDS / Bridge**: WDS 4-address mode or relayd ARP proxy.
  - **Repeater**: one radio as upstream STA and another as local AP, with NAT forwarding configured automatically.
- Scan nearby networks and inspect signal, channel, width and encryption.
- Change country / regulatory domain on all radios (reboot required).

### Clients

- Lists connected clients (including MLO clients) with MAC, SSID, signal, TX/RX rates, WiFi generation, IP address and connection state.
- Expanding a client shows per-link details and Neg-TTLM, and allows disconnecting that client.
- Shows total clients, WiFi 7 client count and average signal.

### Radios

- Shows band, channel, width, TX power and live state per radio.
- Edit channel, channel width, TX power, DFS / background radar, scan options, LPI, TWT, legacy rates, spatial reuse, explicit TxBF and preamble puncturing.
- Switch global TX power mode: regulatory (regdb), eFuse max, or manual per-radio dBm.
- Scan channels to get recommended channels and nearby network counts.

### Diagnostics

- Firmware version, WiFi temperature, SoC temperature, country / regulatory domain and kernel version.
- Radio statistics and recent throughput sparklines.
- MLO / WiFi 7 internals and per-link state; on MT7996 platforms an additional MLD capabilities breakdown is shown.
- Per-band TX power information.
- System log viewer and download.
- Wireless config backup / restore (download a `.txt` backup, upload to restore and reload WiFi automatically).

### Link Policy

- Controls the `mlo-steerd` dynamic MLO link steering daemon (when `/root/mlo-steerd.sh` or an `mlo-steerd` service is installed).
- Steering modes: Auto (SNR-weighted), All links ON and 5G only.
- Shows per-band noise floor, MLO client links, Neg-TTLM negotiation results and daemon log.

## Device compatibility

- Not limited to MT7996 / BPI-R4. The backend discovers PHYs, radios and bands dynamically from `/sys/class/ieee80211/phy*`, `iw dev`, `iw phy` and UCI, so it works with generic OpenWrt WiFi devices, including MediaTek MT7996 / MT7996AV, RTQ7300T and others.
- Radio IDs and bands are read from `/etc/config/wireless` instead of hardcoding `radio0/radio1/radio2`; 6 GHz detection uses `band` / `hwmode` rather than a fixed radio index.
- hwmon temperatures, DFS state and mt76 debug data are matched to the actual PHY automatically; MT7996-specific diagnostic details and the boot-time TX power fix only run when matching hardware is detected and are skipped on other devices.
- The 6 GHz band is automatically restricted to WPA3 / OWE encryption, and channel, width and encryption options follow the bands actually available.

## Interface

- Automatically follows the LuCI light / dark theme; no manual switch.
- Supports `luci-theme-bootstrap` (the OpenWrt 24.10 / 25.12 default) and `luci-theme-argon` 2.x / 3.x.
- Mobile-first layout: on narrow screens the status header collapses, dialogs become bottom sheets, buttons and forms become single-column, and safe-area / notch insets are respected.
- Language follows LuCI settings: English in English environments, Simplified Chinese in `zh_Hans`.

## Theme and compatibility

- Colors come from the theme's CSS variables where available (Bootstrap `--background-color-*`, `--text-color-*`; Argon `--surface-*`, `--text-*`), with built-in light / dark palettes as fallback.
- Dark mode is detected through `data-darkmode`, `data-argon-mode` and similar theme markers; Argon 2 without markers is detected by page background luminance.
- Theme changes (including following the OS dark mode) take effect while the page is open, without reloading.
- On phones: the status header is collapsed by default into a summary row, modals appear as bottom sheets with a slide-up animation, form labels and controls stack vertically, buttons span the full width, and the page respects `safe-area-inset-*`.

## Bundled helpers

- **First-boot defaults** (`/etc/init.d/wifimgr-defaults`): on first boot sets a country code on all radios and applies a default password and WPA3 encryption to factory SSIDs (`OpenWrt`, `OpenWrt-*`, `MT76_AP_MLD`). It runs once, so later user changes survive upgrades.
- **MT7996 boot-time TX power fix** (`/etc/hotplug.d/net/10-mt7996-txpower-fix`): only acts when the mt76 `sku_disable` debugfs entry is present, fixing low TX power on some radios after cold boot on MT7996; it does nothing on other devices.
- **mlo-steerd**: optional MLO link steering daemon, not bundled with this plugin; if installed, the plugin enables it and exposes controls in the Link Policy tab.

## Security notes

- The plugin has root-equivalent privileges: it can change wireless configuration, restart WiFi / the device and execute system commands. Use LuCI only on a trusted LAN and never expose the management page to the public internet.
- All endpoints require a LuCI session and CSRF token; rpcd ACL grants only the required `uci`, `ubus`, `iw`, `hostapd_cli`, `wpa_cli` and debugfs paths.
- Password fields are masked by default; destructive actions (removing a network, disconnecting a client, disabling a radio, changing country, etc.) ask for confirmation first.
- Wireless config backups are downloaded locally in the browser and restored directly through UCI, without third-party services.

## Project layout

```text
luci-app-wifimgr/
├── Makefile                                  # OpenWrt / LuCI packaging
├── htdocs/luci-static/resources/
│   ├── view/wifimgr/index.js                 # Main view (Networks / Clients / Radios / Diagnostics / Link Policy)
│   └── wifimgr/
│       ├── layer1.js                         # System access layer (uci / ubus / iw / sysfs / commands)
│       ├── layer2.js                         # Wireless configuration logic
│       ├── layer3.js                         # Business logic and wizards
│       ├── linkpolicy.js                     # Link Policy tab
│       ├── theme.js                          # LuCI light / dark theme bridge
│       └── ui.css                            # Theme-variable styles and mobile layout
├── po/
│   ├── templates/wifimgr.pot                 # Translation template
│   └── zh_Hans/wifimgr.po                    # Simplified Chinese translation
├── root/
│   ├── etc/hotplug.d/net/10-mt7996-txpower-fix
│   ├── etc/init.d/wifimgr-defaults
│   └── usr/share/
│       ├── luci/menu.d/                      # Menu and hide-original-wireless config
│       └── rpcd/acl.d/                       # rpcd permissions
└── .github/workflows/build.yml               # Automated ipk / apk build and Release
```

## License

[GPL-3.0-only](LICENSE)
