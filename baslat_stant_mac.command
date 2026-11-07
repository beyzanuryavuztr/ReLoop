#!/bin/bash
# ReLoop - STANT MODU (yerel ag) - CIFT TIKLA
# Ayni Wi-Fi/hotspot uzerindeki ziyaretci telefonlari, ekrandaki QR kodunu okutarak
# pasaport sayfasini acabilir. Internete hicbir sey yayinlanmaz.
cd "$(dirname "$0")" || exit 1
exec bash ./baslat_mac.command stant
