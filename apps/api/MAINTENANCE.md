# Delivery maintenance

Apply the database migrations before deploying the API. The Fastpace API has
an independent one-minute cron. The sending worker needs no storage credentials.

- Delivery checks flag overdue messages and Status posts after five minutes.
  The check accounts for retry times, pacing, expired processing locks and
  deliberate pauses. It also detects missing jobs.
- The API calls the authenticated Neon webhook dispatcher every minute.
  A failed check leaves previous incidents open. Five minutes of failed checks
  also trigger a gateway warning for workspaces with connected numbers.
- The dashboard checks the active workspace's alerts each minute while visible.
  Cloudflare logs record `delivery.stalled` and `delivery.recovered` transitions.
  No recipient details or message bodies are included. Check the linked number
  and the queue before retrying any delivery with an uncertain outcome.
- At the start of each UTC hour, up to 20 unreferenced workspace uploads older
  than seven days enter the deletion queue. All scheduled message, Status and
  history references are protected, including canceled and failed records.
  The cron only retires tracked Fastpace upload keys. It never scans the bucket
  for unrelated files. Failed object deletes remain queued for another hour.
  A missing object already satisfies a deletion request.

Inspect `delivery_alerts` for open incidents and `media_deletions` for pending
cleanup. If the API cron fails, check Cloudflare scheduled invocation errors,
the gateway credentials and the Neon function logs. Keep the scheduled trigger
enabled during a sending worker outage so monitoring continues.
