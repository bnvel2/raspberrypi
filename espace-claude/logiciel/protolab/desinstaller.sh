#!/usr/bin/env bash
# ProtoLab — désinstallation (vos projets .protolab ne sont pas touchés)
D="${XDG_DATA_HOME:-$HOME/.local/share}"
rm -rf "$D/protolab" "$D/applications/protolab.desktop" "$D/icons/hicolor/scalable/apps/protolab.svg" "$HOME/.local/bin/protolab"
echo "ProtoLab a été désinstallé. (Préférences du navigateur intégré : ~/.config/protolab — à supprimer si vous le souhaitez.)"
