#!/bin/sh
# Maakt een eigen certificaat voor versleutelde verbindingen binnen het interne netwerk.
# Gebruik: sh scripts/maak-certificaat.sh werkplek.sociom.intern 192.168.1.10
# Heeft de organisatie een eigen interne certificaatautoriteit, gebruik dan een certificaat daarvan.
set -eu
NAAM="${1:-werkplek.intern}"
IP="${2:-127.0.0.1}"
MAP="${SOCIOM_DATA:-$(dirname "$0")/../data}"
mkdir -p "$MAP"
openssl req -x509 -newkey rsa:3072 -nodes -days 825 \
  -keyout "$MAP/tls-sleutel.pem" -out "$MAP/tls-cert.pem" \
  -subj "/CN=$NAAM" -addext "subjectAltName=DNS:$NAAM,DNS:localhost,IP:$IP,IP:127.0.0.1"
chmod 600 "$MAP/tls-sleutel.pem"
echo "Certificaat gemaakt in $MAP"
echo "Start daarna met:"
echo "  SOCIOM_TLS_CERT=$MAP/tls-cert.pem SOCIOM_TLS_SLEUTEL=$MAP/tls-sleutel.pem npm start"
