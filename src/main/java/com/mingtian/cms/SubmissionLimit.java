package com.mingtian.cms;

import java.time.Instant;
import java.util.HashMap;
import java.util.Map;

final class SubmissionLimit {
    private static final int PER_MINUTE = 10;
    private static final int MAX_TRACKED_PEERS = 4096;
    private final Map<String, Integer> submissions = new HashMap<>();
    private long minute = Long.MIN_VALUE;

    synchronized long retryAfter(String peer, Instant now) {
        long seconds = now.getEpochSecond();
        long currentMinute = seconds / 60;
        if (minute != currentMinute) {
            minute = currentMinute;
            submissions.clear();
        }
        Integer total = submissions.get(peer);
        boolean limitReached = total == null ? submissions.size() >= MAX_TRACKED_PEERS : total >= PER_MINUTE;
        if (limitReached) {
            return 60 - seconds % 60;
        }
        submissions.put(peer, total == null ? 1 : total + 1);
        return 0;
    }
}
