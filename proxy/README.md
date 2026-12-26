# Your personal AI proxy (optional)

You only need this if you want the AI assistant. The app works fully without it.

## Why a proxy?

An API key is like a credit card number for an AI provider. Anything saved inside a web app,
including a key, can be read by anyone (or any malicious extension or script) that gets access
to that browser. So the safest setup is:

```
iPhone app  --(access code)-->  your proxy (holds the real key)  -->  Anthropic / OpenAI
```

- The real key lives only in Cloudflare as an encrypted secret. It is never in the app,
  in your code, in Git, or in a backup.
- The app only knows an **access code**. If your phone is lost, change the code and it stops working.
- The proxy only forwards the two kinds of request the app makes, can be locked to your app's
  address, and can enforce a daily request limit.

Cloudflare Workers' free plan allows 100,000 requests a day, far more than you will use.

## Set it up (about 10 minutes, no command line needed)

1. **Get an API key** from the provider you want:
   - Claude: sign in at platform.claude.com, then API keys. Under Limits, set a low monthly
     spend limit (e.g. £5).
   - OpenAI: platform.openai.com, then API keys. Set a budget limit in billing settings.
2. **Create the Worker**: sign up free at dash.cloudflare.com, open **Workers & Pages**,
   create a new Worker from the "Hello World" template and deploy it.
3. Click **Edit code**, delete everything, paste in the whole of `proxy/worker.js`, and **Deploy**.
4. Open the Worker's **Settings > Variables and Secrets** and add, as type **Secret**:
   - `ACCESS_CODE`: a long random password (e.g. four random words plus numbers). You'll type it into the app.
   - `ANTHROPIC_API_KEY` and/or `OPENAI_API_KEY`: the key(s) from step 1.
   - Optional `ALLOWED_ORIGIN`: your app's address once it's hosted, e.g. `https://yourname.github.io`
     (no trailing slash and no path). Leave it out while testing.
5. Optional daily limit: under **Storage & Databases > KV**, create a namespace, then in the Worker's
   **Settings > Bindings** add a KV binding named `USAGE`. Add a plain variable `DAILY_LIMIT`
   (default 100 requests a day).
6. Copy the Worker's address (something like `https://fuel-ai.yourname.workers.dev`).
7. In the app: **Settings > AI assistant**, switch on **Use AI**, choose **My proxy**, paste the
   address and your access code, then tap **Test connection**. The test sends no personal data.

## If something goes wrong

| Message in the app | Likely cause |
| --- | --- |
| The key or access code was rejected | Access code in the app doesn't match `ACCESS_CODE`, or the real key is wrong |
| Access denied | `ALLOWED_ORIGIN` doesn't exactly match the app's address |
| Could not reach the AI service | Wrong proxy address, or you're offline |
| Too many requests, or the daily limit was reached | `DAILY_LIMIT` hit, or the provider's rate limit |

To cut off a lost phone: change `ACCESS_CODE` in Cloudflare. To stop all AI spending: delete the
key in your Anthropic or OpenAI account.

## What the proxy sees

Exactly what the app sends: a summary of your current vehicle (see "Preview what will be shared"
in the app) and your questions. It stores nothing except, if you enable the limit, a request
count per day.


## Update for receipt reading (app version 0.10.0)

Reading receipt photos with AI sends a shrunk photo (about 100-300 KB), so the proxy's size limit was raised
from 200 KB to 1.5 MB. If you set up the proxy before version 0.10.0, paste the new `worker.js` into your
Worker and click **Deploy** again. Nothing else changes.
