#!/bin/bash
cd "$(dirname "$(readlink -f "$0")")"
python3 ecran_rec.py
