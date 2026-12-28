# Releasing

Set `version` in `manifest.json`, merge to `main`, then push the tag `v<version>`. The release workflow:

1. Runs the checks. It stops if the tag is not on `main` or does not match the manifest version.
2. Creates a GitHub release with the zip.
3. Uploads that zip to the Chrome Web Store and submits it for review (`store/publish.sh`, API v2). Until the
   setup below is done, this job only shows a warning.

The store publishes the version when it passes review, with the visibility set in the dashboard.

## Limits of the store API

Do these by hand in the Developer Dashboard:

- Create the item and upload its first version.
- Edit the listing text, images, privacy answers and visibility. `store/listing.md` is the source for the text.
- Read why a review was rejected.

## One-time setup

The workflow stores no key. Google gives a short-lived token to the `store` job of a `v*` tag only.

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
