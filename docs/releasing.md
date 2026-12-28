# Releasing

Set `version` in `manifest.json`, merge to `main`, then push the tag `v<version>`. The release workflow:

1. Runs the checks. It stops if the tag is not on `main` or does not match the manifest version.
2. Creates a GitHub release with the zip.
3. Uploads that zip to the Chrome Web Store and submits it for review (`store/publish.sh`, API v2).
4. Does the same for Edge Add-ons (`store/publish-edge.sh`) and, with the Firefox zip, for addons.mozilla.org
   (`store/publish-amo.sh`).

Until the setup of a store is done, its job only shows a warning.

The Chrome Web Store publishes the version when it passes review, with the visibility set in the dashboard.

## Limits of the store API

Do these by hand in the Developer Dashboard:

- Create the item and upload its first version.
- Edit the listing text, images, privacy answers and visibility. `store/listing.md` is the source for the text.
- Read why a review was rejected.

## Chrome Web Store: one-time setup

This job stores no key. Google gives a short-lived token to the `store` job of a `v*` tag only.

### 1. First submission (dashboard)

1. Register a [developer account](https://chrome.google.com/webstore/devconsole/) and turn on 2-Step Verification.
2. Build the zip with `sh store/package.sh` (or take it from a GitHub release). Upload it, fill out the listing
   and privacy tabs, and submit it.
3. Write down the **item ID** (32 letters, on the item's page) and the **publisher ID** (Publisher > Settings).

### 2. Google Cloud

In [Cloud Shell](https://shell.cloud.google.com), with your own project ID:

```sh
PROJECT_ID=your-project-id
REPO_ID=1515641761 # gh api repos/avekassy1/biscuits -q .id
gcloud config set project "$PROJECT_ID"
gcloud services enable chromewebstore.googleapis.com iam.googleapis.com iamcredentials.googleapis.com sts.googleapis.com
gcloud iam service-accounts create cws-publisher
gcloud iam workload-identity-pools create github --location=global
gcloud iam workload-identity-pools providers create-oidc biscuits --location=global \
  --workload-identity-pool=github --issuer-uri=https://token.actions.githubusercontent.com \
  --attribute-mapping=google.subject=assertion.sub,attribute.repository_id=assertion.repository_id \
  --attribute-condition="assertion.repository_id == '$REPO_ID' && assertion.environment == 'chrome-web-store' && assertion.ref.startsWith('refs/tags/v')"

POOL=$(gcloud iam workload-identity-pools describe github --location=global --format='value(name)')
SA=cws-publisher@$PROJECT_ID.iam.gserviceaccount.com
gcloud iam service-accounts add-iam-policy-binding "$SA" --role=roles/iam.workloadIdentityUser \
  --member="principalSet://iam.googleapis.com/$POOL/attribute.repository_id/$REPO_ID"

echo "GCP_SERVICE_ACCOUNT=$SA"
echo "GCP_WORKLOAD_IDENTITY_PROVIDER=$POOL/providers/biscuits"
```

The service account needs no project role. Do not create a key for it.

### 3. Link the service account (dashboard)

In the Developer Dashboard, open **Account** and add the service account email. A publisher can have only one.

### 4. GitHub

1. **Settings > Environments**: create `chrome-web-store` (or open it, if a release already created it). Under
   **Deployment branches and tags**, select **Selected branches and tags** and add the *tag* rule `v*`.
   Optional: add yourself as a required reviewer to approve each upload.
2. **Settings > Secrets and variables > Actions > Variables**: add these repository variables. None is secret.

   | Variable                         | Value                |
   | -------------------------------- | -------------------- |
   | `CWS_PUBLISHER_ID`               | publisher ID, step 1 |
   | `CWS_EXTENSION_ID`               | item ID, step 1      |
   | `GCP_SERVICE_ACCOUNT`            | printed in step 2    |
   | `GCP_WORKLOAD_IDENTITY_PROVIDER` | printed in step 2    |

## If the store job fails

- The store refuses a version that it already has. So the first tag that this job can upload must have a
  higher version than your manual upload.
- If the upload succeeded and the submission failed, submit the draft in the dashboard.
- If a version is still in review, wait, or cancel that submission in the dashboard. Then re-run the failed job.

## Edge Add-ons: one-time setup

The API only updates an existing product, so the first submission is by hand.

1. Register as an Edge extension developer in
   [Partner Center](https://partner.microsoft.com/dashboard/microsoftedge/public/login?ref=dd) (free).
2. **Create new extension**, upload `dist/biscuits-<version>.zip`, fill out the pages from
   [store/listing.md](../store/listing.md) and publish.
3. Write down the **Product ID** (Extension overview).
4. In Partner Center, open **Publish API**, enable the new experience and create API credentials. Write down the
   **Client ID** and the **API key**.
5. In GitHub, create the environment `edge-add-ons` with the *tag* rule `v*`. Then:

   ```sh
   gh variable set EDGE_PRODUCT_ID
   gh variable set EDGE_CLIENT_ID
   gh secret set EDGE_API_KEY --env edge-add-ons
   ```

The API key expires (Partner Center shows the date). Create a new one and set the secret again.

## Firefox Add-ons: one-time setup

The add-on ID is `biscuits@avekassy1.github.io` (`store/package.sh`). It cannot change after the first submission.

1. Create a [Mozilla account](https://addons.mozilla.org/developers/) with two-step authentication and accept the
   distribution agreement.
2. **Submit a New Add-on** > **On this site**, upload `dist/biscuits-<version>-firefox.zip`, and fill out the listing
   from [store/listing.md](../store/listing.md).
3. Create API credentials on the [API key page](https://addons.mozilla.org/developers/addon/api/key/).
4. In GitHub, create the environment `firefox-add-ons` with the *tag* rule `v*`. Then:

   ```sh
   gh secret set AMO_JWT_ISSUER --env firefox-add-ons
   gh secret set AMO_JWT_SECRET --env firefox-add-ons
   ```

The job sends no source archive. If a version changes generated files and a reviewer asks for the source, upload
`git archive -o dist/source.zip HEAD` on the version's page.

## If the Edge or Firefox job fails

- Both stores refuse a version that they already have, so the first tag that a job can upload must be higher than
  your manual upload.
- If the upload succeeded and the submission failed, finish it in the store's dashboard.
