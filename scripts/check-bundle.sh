#!/bin/sh
# Fails if anything key-shaped is in the built site (dist/web). Run after `vite build` by every deploy.
# Key-shaped values only: supabase-js itself contains the bare prefix `sb_secret_`.
# c2VydmljZV9yb2xl is base64 for "service_role" inside a JWT.
if grep -rEl 'sb_secret_[A-Za-z0-9_-]{10,}|c2VydmljZV9yb2xl|sk-ant-[A-Za-z0-9_-]{10,}|sk-proj-[A-Za-z0-9_-]{10,}|AIza[0-9A-Za-z_-]{30,}' dist/web; then
  echo 'A secret-looking value is in the bundle'; exit 1
fi
