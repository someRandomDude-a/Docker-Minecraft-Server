#!/usr/bin/env bash
set -euo pipefail

# Default JVM flags: G1GC tuned for Minecraft servers (Aikar-style), without
# AlwaysPreTouch so idle memory stays lower. -Xms/-Xmx are added below.
DEFAULT_JAVA_FLAGS="-XX:+UseG1GC -XX:+ParallelRefProcEnabled -XX:MaxGCPauseMillis=200 -XX:+UnlockExperimentalVMOptions -XX:+DisableExplicitGC -XX:G1NewSizePercent=30 -XX:G1MaxNewSizePercent=40 -XX:G1HeapRegionSize=8M -XX:G1ReservePercent=20 -XX:G1HeapWastePercent=5 -XX:G1MixedGCCountTarget=4 -XX:InitiatingHeapOccupancyPercent=15 -XX:G1MixedGCLiveThresholdPercent=90 -XX:G1RSetUpdatingPauseTimePercent=5 -XX:SurvivorRatio=32 -XX:+PerfDisableSharedMem -XX:MaxTenuringThreshold=1 -XX:+ExitOnOutOfMemoryError"
JAVA_FLAGS="${JAVA_FLAGS:-$DEFAULT_JAVA_FLAGS}"

SERVER_DIR="${SERVER_DIR:-/Server}"
cd "$SERVER_DIR"

# Read the Docker-imposed hard memory limit (in MB)
get_container_mem_limit_mb() {
    # cgroup v2
    if [ -f /sys/fs/cgroup/memory.max ]; then
        local val
        val=$(cat /sys/fs/cgroup/memory.max)
        if [ "$val" != "max" ]; then
            echo $(( val / 1048576 ))   # bytes → MB
            return
        fi
    fi
    # cgroup v1
    if [ -f /sys/fs/cgroup/memory/memory.limit_in_bytes ]; then
        local val
        val=$(cat /sys/fs/cgroup/memory/memory.limit_in_bytes)
        # A huge value like 9e18 means "no limit"; use 4 GB fallback
        if [ "$val" -gt 9000000000000000000 ] 2>/dev/null; then
            echo 4096
        else
            echo $(( val / 1048576 ))
        fi
        return
    fi

    # If nothing found, safe fallback
    echo 4096
}

total_mb=$(get_container_mem_limit_mb)
echo "Container hard memory limit: ${total_mb} MB"

# Max Heap = 75% of the limit
heap_mb=$(( total_mb * 75 / 100 ))
echo "Java max heap (-Xmx): ${heap_mb}M"

# Initial heap = 25% of max
xms_mb=$(( heap_mb / 4))
echo "Java initial heap (-Xms): ${xms_mb}M"

# Remove -Xms/-Xmx from JAVA_FLAGS
JAVA_FLAGS_CLEAN=$(echo "$JAVA_FLAGS" | sed -E 's/-Xm[sx][[:space:]]*[^[:space:]]+//g')

# Build final JVM arguments
read -ra JAVA_ARGS <<< "$JAVA_FLAGS_CLEAN"
JAVA_ARGS+=("-Xms${xms_mb}M" "-Xmx${heap_mb}M")
echo "JVM flags: ${JAVA_FLAGS_CLEAN}"

# Server arguments come from the panel's launch file when present (one argument per line),
# otherwise fall back to the original Fabric launcher command.
LAUNCH_ARGS_FILE="$SERVER_DIR/.panel/launch.args"
SERVER_ARGS=()
if [ -s "$LAUNCH_ARGS_FILE" ]; then
    while IFS= read -r line || [ -n "$line" ]; do
        line="${line%$'\r'}"
        if [ -n "$line" ]; then
            SERVER_ARGS+=("$line")
        fi
    done < "$LAUNCH_ARGS_FILE"
fi
if [ "${#SERVER_ARGS[@]}" -eq 0 ]; then
    SERVER_ARGS=(-jar server-launch.jar nogui)
fi

echo "Launching server in ${SERVER_DIR}: ${SERVER_ARGS[*]}"

# Start Minecraft
exec java "${JAVA_ARGS[@]}" "${SERVER_ARGS[@]}"
