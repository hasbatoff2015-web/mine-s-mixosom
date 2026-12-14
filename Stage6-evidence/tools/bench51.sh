set -eu
export F=$D/sim51
cd "$E"
bash tools/client51.sh
TAG=load51 SAMPLES=100 COUNTS='2 10 20 25 50' PACE=1 bash tools/load51.sh
TAG=load51 SAMPLES=50 COUNTS=100 PACE=1 bash tools/load51.sh
