/*
 * One-off migration for the grouped User and Question schemas (`update/schema` branch).
 *
 * 1. Migrates legacy flat `users` fields into their grouped subdocuments:
 *    `auth` (smsOtp, emailOtp, emailVerifiedAt, tokenVersion, lastLoginAt),
 *    `moderation` (verificationStatus, suspension, ban, rejection),
 *    `location`, `personal`, `farming`, `education`, `organization` (+ `location`),
 *    `consent`, `integrations`, `adminProvisioning`, and unsets the old flat keys.
 *    Skips foreign-app user docs (e.g. `firebaseUID` / `provider`) sharing a cluster DB.
 * 2. Migrates legacy flat `questions` fields into their grouped subdocuments:
 *    `context`, `location` (+ `captured`), `media`, `review`, `duplicate`,
 *    and unsets the old flat keys.
 * 3. Drops obsolete single-field flat indexes and ensures all new nested indexes exist.
 *
 * Usage:
 *   MONGODB_URL="mongodb+srv://..." node scripts/migrations/group-user-and-question-fields.js --dry-run
 *   MONGODB_URL="mongodb+srv://..." node scripts/migrations/group-user-and-question-fields.js
 *
 * Safe to run multiple times (idempotent). Never overwrites populated nested values with stale flat values.
 */
const mongoose = require('mongoose');

const DRY_RUN = process.argv.includes('--dry-run');
const SKIP_INDEXES = process.argv.includes('--skip-indexes');

const LEGACY_USER_FLAT_KEYS = [
  'otpHash',
  'otpExpiresAt',
  'otpAttempts',
  'emailOtpHash',
  'emailOtpExpiresAt',
  'emailOtpTarget',
  'emailOtpPurpose',
  'emailOtpAttempts',
  'emailVerifiedAt',
  'tokenVersion',
  'lastLoginAt',
  'verificationStatus',
  'suspendedAt',
  'suspendedUntil',
  'suspendedReason',
  'bannedAt',
  'bannedReason',
  'rejectionReason',
  'rejectedAt',
  'state',
  'district',
  'block',
  'village',
  'kvk',
  'age',
  'gender',
  'farmSize',
  'season',
  'cropType',
  'crops',
  'courseName',
  'collegeName',
  'universityName',
  'organisationType',
  'organizationName',
  'organizationRole',
  'numberOfFarmers',
  'organizationState',
  'organizationDistrict',
  'organizationBlock',
  'organizationVillage',
  'consentGiven',
  'consentTimestamp',
  'acceptedTermsVersion',
  'acceptedTermsDocId',
  'acceptedTermsAt',
  'acceptedPrivacyVersion',
  'acceptedPrivacyDocId',
  'acceptedPrivacyAt',
  'expoPushToken',
  'razorpayContactId',
  'isUserCreatedBySuperAdmin',
  'profileCreatedByAdminCompleted',
];

const LEGACY_QUESTION_FLAT_KEYS = [
  'domains',
  'season',
  'cropType',
  'agroClimaticZone',
  'state',
  'district',
  'block',
  'submissionLocation',
  'mediaType',
  'mediaUrls',
  'audioUrls',
  'reviewerId',
  'reviewedAt',
  'approvalReason',
  'heldReason',
  'rejectionReason',
  'duplicateFlag',
  'duplicateOfId',
  'is_Anveshan',
];

function isQuestionCollectionUser(doc) {
  if ('firebaseUID' in doc || 'provider' in doc) return false;
  return (
    'mobileNumber' in doc ||
    'verificationStatus' in doc ||
    'moderation' in doc ||
    'auth' in doc ||
    'consentGiven' in doc ||
    'consent' in doc ||
    'otpHash' in doc ||
    'emailOtpHash' in doc ||
    'languagePreference' in doc ||
    'isAnveshanUser' in doc ||
    'is_tester' in doc ||
    'adminProvisioning' in doc
  );
}

function hasAnyKey(doc, keys) {
  return keys.some((k) => k in doc);
}

/** Prefer populated nested value; fall back to flat value or schema default. */
function pickVal(nestedVal, flatVal, fallback) {
  if (nestedVal !== undefined && nestedVal !== null && nestedVal !== '') {
    return nestedVal;
  }
  if (flatVal !== undefined && flatVal !== null && flatVal !== '') {
    return flatVal;
  }
  if (nestedVal !== undefined) return nestedVal;
  if (flatVal !== undefined) return flatVal;
  return fallback;
}

function pickBool(nestedVal, flatVal, fallback = false) {
  if (nestedVal === true || flatVal === true) return true;
  if (typeof nestedVal === 'boolean') return nestedVal;
  if (typeof flatVal === 'boolean') return flatVal;
  return fallback;
}

function pickArray(nestedVal, flatVal) {
  if (Array.isArray(nestedVal) && nestedVal.length > 0) return nestedVal;
  if (Array.isArray(flatVal) && flatVal.length > 0) return flatVal;
  if (Array.isArray(nestedVal)) return nestedVal;
  if (Array.isArray(flatVal)) return flatVal;
  return [];
}

function pickLatestDate(nestedVal, flatVal) {
  const nDate = nestedVal ? new Date(nestedVal) : null;
  const fDate = flatVal ? new Date(flatVal) : null;
  const nValid = nDate && !Number.isNaN(nDate.getTime());
  const fValid = fDate && !Number.isNaN(fDate.getTime());
  if (nValid && fValid) return nDate >= fDate ? nDate : fDate;
  if (nValid) return nDate;
  if (fValid) return fDate;
  return null;
}

function buildUserSetPayload(doc) {
  const auth = doc.auth && typeof doc.auth === 'object' ? doc.auth : {};
  const smsOtp = auth.smsOtp && typeof auth.smsOtp === 'object' ? auth.smsOtp : {};
  const emailOtp = auth.emailOtp && typeof auth.emailOtp === 'object' ? auth.emailOtp : {};

  const moderation = doc.moderation && typeof doc.moderation === 'object' ? doc.moderation : {};
  const suspension =
    moderation.suspension && typeof moderation.suspension === 'object' ? moderation.suspension : {};
  const ban = moderation.ban && typeof moderation.ban === 'object' ? moderation.ban : {};
  const rejection =
    moderation.rejection && typeof moderation.rejection === 'object' ? moderation.rejection : {};

  const location = doc.location && typeof doc.location === 'object' ? doc.location : {};
  const personal = doc.personal && typeof doc.personal === 'object' ? doc.personal : {};
  const farming = doc.farming && typeof doc.farming === 'object' ? doc.farming : {};
  const education = doc.education && typeof doc.education === 'object' ? doc.education : {};
  const organization =
    doc.organization && typeof doc.organization === 'object' ? doc.organization : {};
  const orgLoc =
    organization.location && typeof organization.location === 'object' ? organization.location : {};
  const consent = doc.consent && typeof doc.consent === 'object' ? doc.consent : {};
  const integrations =
    doc.integrations && typeof doc.integrations === 'object' ? doc.integrations : {};
  const adminProvisioning =
    doc.adminProvisioning && typeof doc.adminProvisioning === 'object'
      ? doc.adminProvisioning
      : {};

  const nestedToken = typeof auth.tokenVersion === 'number' ? auth.tokenVersion : 0;
  const flatToken = typeof doc.tokenVersion === 'number' ? doc.tokenVersion : 0;

  return {
    auth: {
      smsOtp: {
        hash: pickVal(smsOtp.hash, doc.otpHash, null),
        expiresAt: pickVal(smsOtp.expiresAt, doc.otpExpiresAt, null),
        attempts:
          typeof smsOtp.attempts === 'number'
            ? smsOtp.attempts
            : typeof doc.otpAttempts === 'number'
              ? doc.otpAttempts
              : 0,
      },
      emailOtp: {
        hash: pickVal(emailOtp.hash, doc.emailOtpHash, null),
        expiresAt: pickVal(emailOtp.expiresAt, doc.emailOtpExpiresAt, null),
        target: pickVal(emailOtp.target, doc.emailOtpTarget, null),
        purpose: pickVal(emailOtp.purpose, doc.emailOtpPurpose, null),
        attempts:
          typeof emailOtp.attempts === 'number'
            ? emailOtp.attempts
            : typeof doc.emailOtpAttempts === 'number'
              ? doc.emailOtpAttempts
              : 0,
      },
      emailVerifiedAt: pickVal(auth.emailVerifiedAt, doc.emailVerifiedAt, null),
      tokenVersion: Math.max(nestedToken, flatToken),
      lastLoginAt: pickLatestDate(auth.lastLoginAt, doc.lastLoginAt),
    },
    moderation: {
      verificationStatus:
        moderation.verificationStatus && moderation.verificationStatus !== 'pending'
          ? moderation.verificationStatus
          : doc.verificationStatus && doc.verificationStatus !== 'pending'
            ? doc.verificationStatus
            : pickVal(moderation.verificationStatus, doc.verificationStatus, 'pending'),
      suspension: {
        at: pickVal(suspension.at, doc.suspendedAt, null),
        until: pickVal(suspension.until, doc.suspendedUntil, null),
        reason: pickVal(suspension.reason, doc.suspendedReason, null),
      },
      ban: {
        at: pickVal(ban.at, doc.bannedAt, null),
        reason: pickVal(ban.reason, doc.bannedReason, null),
      },
      rejection: {
        at: pickVal(rejection.at, doc.rejectedAt, null),
        reason: pickVal(rejection.reason, doc.rejectionReason, null),
      },
    },
    location: {
      state: pickVal(location.state, doc.state, ''),
      district: pickVal(location.district, doc.district, ''),
      block: pickVal(location.block, doc.block, null),
      village: pickVal(location.village, doc.village, null),
      kvk: pickVal(location.kvk, doc.kvk, null),
    },
    personal: {
      age: pickVal(personal.age, doc.age, null),
      gender: pickVal(personal.gender, doc.gender, null),
    },
    farming: {
      farmSize: pickVal(farming.farmSize, doc.farmSize, null),
      season: pickVal(farming.season, doc.season, null),
      cropType: pickVal(farming.cropType, doc.cropType, null),
      crops: pickArray(farming.crops, doc.crops),
    },
    education: {
      courseName: pickVal(education.courseName, doc.courseName, null),
      collegeName: pickVal(education.collegeName, doc.collegeName, null),
      universityName: pickVal(education.universityName, doc.universityName, null),
    },
    organization: {
      type: pickVal(organization.type, doc.organisationType, null),
      name: pickVal(organization.name, doc.organizationName, null),
      role: pickVal(organization.role, doc.organizationRole, null),
      numberOfFarmers: pickVal(organization.numberOfFarmers, doc.numberOfFarmers, null),
      location: {
        states: pickVal(orgLoc.states, doc.organizationState, null),
        district: pickVal(orgLoc.district, doc.organizationDistrict, null),
        block: pickVal(orgLoc.block, doc.organizationBlock, null),
        village: pickVal(orgLoc.village, doc.organizationVillage, null),
      },
    },
    consent: {
      given: pickBool(consent.given, doc.consentGiven, false),
      acceptedAt: pickVal(consent.acceptedAt, doc.consentTimestamp, null),
      acceptedTermsVersion: pickVal(consent.acceptedTermsVersion, doc.acceptedTermsVersion, null),
      acceptedTermsDocId: pickVal(consent.acceptedTermsDocId, doc.acceptedTermsDocId, null),
      acceptedTermsAt: pickVal(consent.acceptedTermsAt, doc.acceptedTermsAt, null),
      acceptedPrivacyVersion: pickVal(
        consent.acceptedPrivacyVersion,
        doc.acceptedPrivacyVersion,
        null,
      ),
      acceptedPrivacyDocId: pickVal(consent.acceptedPrivacyDocId, doc.acceptedPrivacyDocId, null),
      acceptedPrivacyAt: pickVal(consent.acceptedPrivacyAt, doc.acceptedPrivacyAt, null),
    },
    integrations: {
      expoPushToken: pickVal(integrations.expoPushToken, doc.expoPushToken, null),
      razorpayContactId: pickVal(integrations.razorpayContactId, doc.razorpayContactId, null),
    },
    adminProvisioning: {
      createdBySuperAdmin: pickBool(
        adminProvisioning.createdBySuperAdmin,
        doc.isUserCreatedBySuperAdmin,
        false,
      ),
      profileCompleted: pickBool(
        adminProvisioning.profileCompleted,
        doc.profileCreatedByAdminCompleted,
        false,
      ),
    },
  };
}

function buildQuestionSetPayload(doc) {
  const context = doc.context && typeof doc.context === 'object' ? doc.context : {};
  const location = doc.location && typeof doc.location === 'object' ? doc.location : {};
  const media = doc.media && typeof doc.media === 'object' ? doc.media : {};
  const review = doc.review && typeof doc.review === 'object' ? doc.review : {};
  const duplicate = doc.duplicate && typeof doc.duplicate === 'object' ? doc.duplicate : {};

  return {
    context: {
      domains: pickArray(context.domains, doc.domains),
      season: pickVal(context.season, doc.season, ''),
      cropType: pickVal(context.cropType, doc.cropType, ''),
      agroClimaticZone: pickVal(context.agroClimaticZone, doc.agroClimaticZone, null),
    },
    location: {
      state: pickVal(location.state, doc.state, ''),
      district: pickVal(location.district, doc.district, ''),
      block: pickVal(location.block, doc.block, null),
      captured: pickVal(location.captured, doc.submissionLocation, null),
    },
    media: {
      type:
        media.type && media.type !== 'none'
          ? media.type
          : doc.mediaType && doc.mediaType !== 'none'
            ? doc.mediaType
            : pickVal(media.type, doc.mediaType, 'none'),
      urls: pickVal(media.urls, doc.mediaUrls, null),
      audioUrls: pickVal(media.audioUrls, doc.audioUrls, null),
    },
    review: {
      reviewerId: pickVal(review.reviewerId, doc.reviewerId, null),
      reviewedAt: pickVal(review.reviewedAt, doc.reviewedAt, null),
      approvalReason: pickVal(review.approvalReason, doc.approvalReason, null),
      heldReason: pickVal(review.heldReason, doc.heldReason, null),
      rejectionReason: pickVal(review.rejectionReason, doc.rejectionReason, null),
    },
    duplicate: {
      isDuplicate: pickBool(duplicate.isDuplicate, doc.duplicateFlag, false),
      ofId: pickVal(duplicate.ofId, doc.duplicateOfId, null),
    },
    isAnveshan: pickBool(doc.isAnveshan, doc.is_Anveshan, false),
  };
}

function buildUnsetMap(doc, keys) {
  const unset = {};
  for (const key of keys) {
    if (key in doc) unset[key] = '';
  }
  return unset;
}

const REQUIRED_USER_GROUPS = [
  'auth',
  'moderation',
  'location',
  'personal',
  'farming',
  'education',
  'organization',
  'consent',
  'integrations',
  'adminProvisioning',
];

const REQUIRED_QUESTION_GROUPS = ['context', 'location', 'media', 'review', 'duplicate'];

async function migrateUsers(db) {
  const usersCol = db.collection('users');
  const docs = await usersCol.find({}).toArray();

  let scannedQcUsers = 0;
  let skippedForeign = 0;
  let alreadyAligned = 0;
  const ops = [];

  for (const doc of docs) {
    if (!isQuestionCollectionUser(doc)) {
      skippedForeign += 1;
      continue;
    }
    scannedQcUsers += 1;

    const needsFlatMigration = hasAnyKey(doc, LEGACY_USER_FLAT_KEYS);
    const missingGroups = REQUIRED_USER_GROUPS.some(
      (group) => doc[group] == null || typeof doc[group] !== 'object',
    );

    if (!needsFlatMigration && !missingGroups) {
      alreadyAligned += 1;
      continue;
    }

    const $set = buildUserSetPayload(doc);
    const $unset = buildUnsetMap(doc, LEGACY_USER_FLAT_KEYS);
    const update = Object.keys($unset).length > 0 ? { $set, $unset } : { $set };

    ops.push({
      updateOne: {
        filter: { _id: doc._id },
        update,
      },
    });
  }

  let modified = 0;
  if (!DRY_RUN && ops.length > 0) {
    const res = await usersCol.bulkWrite(ops, { ordered: false });
    modified = res.modifiedCount;
  }

  console.log(
    `users: total=${docs.length}, qcUsers=${scannedQcUsers}, skippedForeign=${skippedForeign}, ` +
      `alreadyAligned=${alreadyAligned}, toUpdate=${ops.length}, modified=${DRY_RUN ? '0 (dry-run)' : modified}`,
  );
}

async function migrateQuestions(db) {
  const questionsCol = db.collection('questions');
  const docs = await questionsCol.find({}, { projection: { embedding: 0 } }).toArray();

  let alreadyAligned = 0;
  const ops = [];

  for (const doc of docs) {
    const needsFlatMigration = hasAnyKey(doc, LEGACY_QUESTION_FLAT_KEYS);
    const missingGroups = REQUIRED_QUESTION_GROUPS.some(
      (group) => doc[group] == null || typeof doc[group] !== 'object',
    );

    if (!needsFlatMigration && !missingGroups) {
      alreadyAligned += 1;
      continue;
    }

    const $set = buildQuestionSetPayload(doc);
    const $unset = buildUnsetMap(doc, LEGACY_QUESTION_FLAT_KEYS);
    const update = Object.keys($unset).length > 0 ? { $set, $unset } : { $set };

    ops.push({
      updateOne: {
        filter: { _id: doc._id },
        update,
      },
    });
  }

  let modified = 0;
  if (!DRY_RUN && ops.length > 0) {
    const res = await questionsCol.bulkWrite(ops, { ordered: false });
    modified = res.modifiedCount;
  }

  console.log(
    `questions: total=${docs.length}, alreadyAligned=${alreadyAligned}, ` +
      `toUpdate=${ops.length}, modified=${DRY_RUN ? '0 (dry-run)' : modified}`,
  );
}

function matchesIndexKey(existingIdx, targetKey) {
  const isText = Object.values(targetKey).includes('text');
  if (isText) {
    return (
      Boolean(existingIdx.weights) &&
      Object.keys(targetKey).every((k) => k in existingIdx.weights)
    );
  }
  const ka = Object.keys(existingIdx.key);
  const kb = Object.keys(targetKey);
  return ka.length === kb.length && ka.every((k, i) => k === kb[i] && existingIdx.key[k] === targetKey[k]);
}

async function syncCollectionIndexes(collection, legacyKeysToDrop, desiredIndexes, label) {
  const existing = await collection.indexes();

  for (const legacyKey of legacyKeysToDrop) {
    for (const idx of existing) {
      if (idx.name === '_id_') continue;
      if (matchesIndexKey(idx, legacyKey)) {
        if (DRY_RUN) {
          console.log(`${label}: [dry-run] would drop legacy index ${idx.name}`);
        } else {
          await collection.dropIndex(idx.name);
          console.log(`${label}: dropped legacy index ${idx.name}`);
        }
      }
    }
  }

  for (const { key, options } of desiredIndexes) {
    const exists = existing.some((idx) => matchesIndexKey(idx, key));
    if (!exists) {
      if (DRY_RUN) {
        console.log(`${label}: [dry-run] would create index ${JSON.stringify(key)}`);
      } else {
        await collection.createIndex(key, options ?? {});
        console.log(`${label}: created index ${JSON.stringify(key)}`);
      }
    }
  }
}

async function syncIndexes(db) {
  await syncCollectionIndexes(
    db.collection('users'),
    [{ organisationType: 1 }, { state: 1 }, { verificationStatus: 1 }],
    [
      { key: { role: 1 } },
      { key: { category: 1 } },
      { key: { isAnveshanUser: 1 } },
      { key: { 'organization.type': 1 } },
      { key: { 'location.state': 1 } },
      { key: { 'moderation.verificationStatus': 1 } },
      {
        key: { mobileNumber: 1 },
        options: {
          unique: true,
          partialFilterExpression: { isDeleted: false, mobileNumber: { $type: 'string' } },
        },
      },
      {
        key: { username: 1 },
        options: {
          unique: true,
          partialFilterExpression: { isDeleted: false, username: { $type: 'string' } },
        },
      },
      {
        key: { email: 1 },
        options: {
          unique: true,
          partialFilterExpression: { isDeleted: false, email: { $type: 'string' } },
        },
      },
    ],
    'users',
  );

  await syncCollectionIndexes(
    db.collection('questions'),
    [{ domains: 1 }, { cropType: 1 }, { state: 1 }, { duplicateOfId: 1 }],
    [
      { key: { userId: 1 } },
      { key: { language: 1 } },
      { key: { status: 1 } },
      { key: { submittedAt: 1 } },
      { key: { 'context.domains': 1 } },
      { key: { 'context.cropType': 1 } },
      { key: { 'location.state': 1 } },
      { key: { 'duplicate.ofId': 1 } },
      { key: { questionText: 'text' } },
      { key: { userId: 1, submittedAt: -1 } },
      { key: { status: 1, submittedAt: -1 } },
    ],
    'questions',
  );
}

async function main() {
  const uri = process.env.MONGODB_URL;
  if (!uri) throw new Error('MONGODB_URL is required');

  await mongoose.connect(uri);
  const db = mongoose.connection.db;
  console.log(`Connected to database "${db.databaseName}" (dryRun=${DRY_RUN})`);

  await migrateUsers(db);
  await migrateQuestions(db);

  if (!SKIP_INDEXES) {
    await syncIndexes(db);
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
