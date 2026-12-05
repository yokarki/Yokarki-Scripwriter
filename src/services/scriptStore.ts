import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  GeneratedScriptPayload,
  ScriptInputs,
  ScriptProjectRecord,
  ScriptVersionRecord,
} from '../types/script';

const LOCAL_PROJECTS_KEY = 'arcscript_local_projects_v1';
const LOCAL_VERSIONS_KEY = 'arcscript_local_versions_v1';

function createSafeId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID().replace(/[^a-zA-Z0-9_-]/g, '')
      : `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}_${rand}`.slice(0, 64);
}

function toIsoString(val: unknown): string {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

function truncate(str: string, max: number): string {
  return str.length > max ? str.slice(0, max) : str;
}

function sanitizeVersionInputs(inputs: ScriptInputs, payload: GeneratedScriptPayload): ScriptInputs {
  return {
    topic: truncate(inputs.topic.trim(), 2000),
    singlePayoff: truncate(inputs.singlePayoff.trim(), 1000),
    language: inputs.language === 'ne' ? 'ne' : 'en',
    requestedFormat: inputs.requestedFormat,
    resolvedFormat: payload.resolvedFormat,
    requestedHookFormula: inputs.requestedHookFormula,
    resolvedHookFormula: payload.resolvedHookFormula,
    targetLengthMinutes: Math.min(60, Math.max(1, Number(inputs.targetLengthMinutes) || 8)),
    speakingPaceWpm: Math.min(240, Math.max(80, Math.round(Number(inputs.speakingPaceWpm) || 150))),
    thumbnailPromise: truncate((inputs.thumbnailPromise || payload.thumbnailPromise || '').trim(), 500),
    keyPoints: truncate((inputs.keyPoints || '').trim(), 3000),
  };
}

function sanitizePayloadForFirestore(payload: GeneratedScriptPayload) {
  return {
    workingTitle: truncate(payload.workingTitle.trim() || 'Untitled Script', 200),
    thumbnailPromise: truncate((payload.thumbnailPromise || '').trim(), 500),
    hook: {
      formula: truncate(payload.hook.formula || payload.resolvedHookFormula, 60),
      timestamp: truncate(payload.hook.timestamp || '0:00-0:30', 40),
      wordBudget: Math.max(1, Math.min(500, Math.round(payload.hook.wordBudget || 75))),
      openingLine: truncate(payload.hook.openingLine || '-', 1000),
      payoffTease: truncate(payload.hook.payoffTease || '-', 1000),
      visualCue: truncate(payload.hook.visualCue || '[VISUAL: Close-up]', 1000),
      spokenText: truncate(payload.hook.spokenText || '-', 3000),
    },
    beats: payload.beats.slice(0, 8).map((b, idx) => ({
      beatNumber: Math.max(1, Math.round(b.beatNumber || idx + 1)),
      title: truncate(b.title || `Beat ${idx + 1}`, 200),
      timestamp: truncate(b.timestamp || '-', 40),
      wordBudget: Math.max(1, Math.round(b.wordBudget || 200)),
      miniHook: truncate(b.miniHook || '-', 1000),
      delivery: truncate(b.delivery || '-', 4000),
      bridge: truncate(b.bridge || '-', 1000),
      patternInterrupt: truncate(b.patternInterrupt || 'None', 600),
      isMidpointBeat: Boolean(b.isMidpointBeat),
      midpointTrigger: truncate(b.midpointTrigger || '', 600),
      spokenText: truncate(b.spokenText || '-', 8000),
    })),
    payoff: {
      timestamp: truncate(payload.payoff.timestamp || '-', 40),
      wordBudget: Math.max(1, Math.min(1000, Math.round(payload.payoff.wordBudget || 120))),
      takeawayRecap: (payload.payoff.takeawayRecap.length > 0
        ? payload.payoff.takeawayRecap
        : ['Summary takeaway.']
      )
        .slice(0, 10)
        .map((item) => truncate(item, 600)),
      bonusInsight: truncate(payload.payoff.bonusInsight || '-', 1500),
      specificCta: truncate(payload.payoff.specificCta || '-', 1000),
      spokenText: truncate(payload.payoff.spokenText || '-', 5000),
    },
    fullScriptMarkdown: truncate(payload.fullScriptMarkdown || '-', 60000),
    beatSheetMarkdown: truncate(payload.beatSheetMarkdown || '-', 30000),
    totalWordCount: Math.max(1, Math.min(30000, Math.round(payload.totalWordCount || 1))),
    estimatedMinutes: Math.max(0.1, Math.min(120, Number(payload.estimatedMinutes) || 1)),
  };
}

export async function ensureUserProfile(user: User): Promise<void> {
  const userPath = `users/${user.uid}`;
  try {
    const userRef = doc(db, 'users', user.uid);
    const snap = await getDoc(userRef);
    const displayName = truncate(user.displayName || user.email?.split('@')[0] || 'Creator', 120);
    const photoUrl = truncate(user.photoURL || '', 500);

    if (!snap.exists()) {
      await setDoc(userRef, {
        ownerId: user.uid,
        displayName,
        ...(photoUrl ? { photoUrl } : {}),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }
}

export async function listScriptProjects(uid: string | null): Promise<ScriptProjectRecord[]> {
  if (!uid) {
    return readLocalProjects();
  }
  const path = `users/${uid}/scripts`;
  try {
    const q = query(collection(db, path), where('ownerId', '==', uid), limit(50));
    const snapshot = await getDocs(q);
    const items: ScriptProjectRecord[] = snapshot.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: String(data.ownerId),
        title: String(data.title),
        topic: String(data.topic),
        singlePayoff: String(data.singlePayoff),
        resolvedFormat: data.resolvedFormat,
        targetLengthMinutes: Number(data.targetLengthMinutes),
        latestVersionNumber: Number(data.latestVersionNumber),
        createdAtIso: toIsoString(data.createdAt),
        updatedAtIso: toIsoString(data.updatedAt),
        storageSource: 'cloud',
      };
    });
    return items.sort((a, b) => b.updatedAtIso.localeCompare(a.updatedAtIso));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function listScriptVersions(
  uid: string | null,
  scriptId: string
): Promise<ScriptVersionRecord[]> {
  if (!uid) {
    return readLocalVersions()
      .filter((v) => v.scriptId === scriptId)
      .sort((a, b) => b.versionNumber - a.versionNumber);
  }
  const path = `users/${uid}/scripts/${scriptId}/versions`;
  try {
    const q = query(collection(db, path), where('ownerId', '==', uid), limit(50));
    const snapshot = await getDocs(q);
    const versions: ScriptVersionRecord[] = snapshot.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: String(data.ownerId),
        scriptId: String(data.scriptId),
        versionNumber: Number(data.versionNumber),
        versionLabel: String(data.versionLabel),
        workingTitle: String(data.workingTitle),
        thumbnailPromise: String(data.thumbnailPromise || ''),
        inputs: {
          ...data.inputs,
          language: data.inputs?.language === 'ne' ? 'ne' : 'en',
        },
        hook: data.hook,
        beats: data.beats,
        payoff: data.payoff,
        fullScriptMarkdown: String(data.fullScriptMarkdown),
        beatSheetMarkdown: String(data.beatSheetMarkdown),
        totalWordCount: Number(data.totalWordCount),
        estimatedMinutes: Number(data.estimatedMinutes),
        createdAtIso: toIsoString(data.createdAt),
        storageSource: 'cloud',
      };
    });
    return versions.sort((a, b) => b.versionNumber - a.versionNumber);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveGeneratedScriptVersion(params: {
  user: User | null;
  existingProject: ScriptProjectRecord | null;
  inputs: ScriptInputs;
  payload: GeneratedScriptPayload;
  versionLabel: string;
}): Promise<{ project: ScriptProjectRecord; version: ScriptVersionRecord }> {
  const { user, existingProject, inputs, payload, versionLabel } = params;
  const cleanInputs = sanitizeVersionInputs(inputs, payload);
  const cleanPayload = sanitizePayloadForFirestore(payload);
  const nowIso = new Date().toISOString();

  // Local workspace mode when signed out
  if (!user) {
    const projectId = existingProject?.id || createSafeId('scr');
    const nextVersionNumber = existingProject ? existingProject.latestVersionNumber + 1 : 1;
    const versionId = createSafeId(`v${nextVersionNumber}`);

    const project: ScriptProjectRecord = {
      id: projectId,
      ownerId: 'local',
      title: cleanPayload.workingTitle,
      topic: cleanInputs.topic,
      singlePayoff: cleanInputs.singlePayoff,
      resolvedFormat: cleanInputs.resolvedFormat,
      targetLengthMinutes: cleanInputs.targetLengthMinutes,
      latestVersionNumber: nextVersionNumber,
      createdAtIso: existingProject?.createdAtIso || nowIso,
      updatedAtIso: nowIso,
      storageSource: 'local',
    };

    const version: ScriptVersionRecord = {
      id: versionId,
      ownerId: 'local',
      scriptId: projectId,
      versionNumber: nextVersionNumber,
      versionLabel: truncate(versionLabel, 120),
      workingTitle: cleanPayload.workingTitle,
      thumbnailPromise: cleanPayload.thumbnailPromise,
      inputs: cleanInputs,
      hook: cleanPayload.hook,
      beats: cleanPayload.beats,
      payoff: cleanPayload.payoff,
      fullScriptMarkdown: cleanPayload.fullScriptMarkdown,
      beatSheetMarkdown: cleanPayload.beatSheetMarkdown,
      totalWordCount: cleanPayload.totalWordCount,
      estimatedMinutes: cleanPayload.estimatedMinutes,
      createdAtIso: nowIso,
      storageSource: 'local',
    };

    const existingProjects = readLocalProjects().filter((p) => p.id !== projectId);
    writeLocalProjects([project, ...existingProjects]);
    const existingVersions = readLocalVersions();
    writeLocalVersions([version, ...existingVersions]);

    return { project, version };
  }

  // Cloud Firestore mode when authenticated
  await ensureUserProfile(user);
  const uid = user.uid;
  const isNewCloudProject = !existingProject || existingProject.storageSource === 'local';
  const scriptId = isNewCloudProject ? createSafeId('scr') : existingProject.id;
  const nextVersionNumber = isNewCloudProject ? 1 : existingProject.latestVersionNumber + 1;
  const versionId = createSafeId(`v${nextVersionNumber}`);

  const scriptRef = doc(db, 'users', uid, 'scripts', scriptId);
  const versionRef = doc(db, 'users', uid, 'scripts', scriptId, 'versions', versionId);

  try {
    const batch = writeBatch(db);
    if (isNewCloudProject) {
      batch.set(scriptRef, {
        ownerId: uid,
        title: cleanPayload.workingTitle,
        topic: cleanInputs.topic,
        singlePayoff: cleanInputs.singlePayoff,
        resolvedFormat: cleanInputs.resolvedFormat,
        targetLengthMinutes: cleanInputs.targetLengthMinutes,
        latestVersionNumber: nextVersionNumber,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.update(scriptRef, {
        title: cleanPayload.workingTitle,
        topic: cleanInputs.topic,
        singlePayoff: cleanInputs.singlePayoff,
        resolvedFormat: cleanInputs.resolvedFormat,
        targetLengthMinutes: cleanInputs.targetLengthMinutes,
        latestVersionNumber: nextVersionNumber,
        updatedAt: serverTimestamp(),
      });
    }

    batch.set(versionRef, {
      ownerId: uid,
      scriptId,
      versionNumber: nextVersionNumber,
      versionLabel: truncate(versionLabel, 120),
      workingTitle: cleanPayload.workingTitle,
      thumbnailPromise: cleanPayload.thumbnailPromise,
      inputs: cleanInputs,
      hook: cleanPayload.hook,
      beats: cleanPayload.beats,
      payoff: cleanPayload.payoff,
      fullScriptMarkdown: cleanPayload.fullScriptMarkdown,
      beatSheetMarkdown: cleanPayload.beatSheetMarkdown,
      totalWordCount: cleanPayload.totalWordCount,
      estimatedMinutes: cleanPayload.estimatedMinutes,
      createdAt: serverTimestamp(),
    });

    await batch.commit();

    const project: ScriptProjectRecord = {
      id: scriptId,
      ownerId: uid,
      title: cleanPayload.workingTitle,
      topic: cleanInputs.topic,
      singlePayoff: cleanInputs.singlePayoff,
      resolvedFormat: cleanInputs.resolvedFormat,
      targetLengthMinutes: cleanInputs.targetLengthMinutes,
      latestVersionNumber: nextVersionNumber,
      createdAtIso: isNewCloudProject ? nowIso : existingProject.createdAtIso,
      updatedAtIso: nowIso,
      storageSource: 'cloud',
    };

    const version: ScriptVersionRecord = {
      id: versionId,
      ownerId: uid,
      scriptId,
      versionNumber: nextVersionNumber,
      versionLabel: truncate(versionLabel, 120),
      workingTitle: cleanPayload.workingTitle,
      thumbnailPromise: cleanPayload.thumbnailPromise,
      inputs: cleanInputs,
      hook: cleanPayload.hook,
      beats: cleanPayload.beats,
      payoff: cleanPayload.payoff,
      fullScriptMarkdown: cleanPayload.fullScriptMarkdown,
      beatSheetMarkdown: cleanPayload.beatSheetMarkdown,
      totalWordCount: cleanPayload.totalWordCount,
      estimatedMinutes: cleanPayload.estimatedMinutes,
      createdAtIso: nowIso,
      storageSource: 'cloud',
    };

    return { project, version };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}/scripts/${scriptId}/versions/${versionId}`);
  }
}

export async function deleteScriptProject(
  user: User | null,
  project: ScriptProjectRecord
): Promise<void> {
  if (!user || project.storageSource === 'local') {
    writeLocalProjects(readLocalProjects().filter((p) => p.id !== project.id));
    writeLocalVersions(readLocalVersions().filter((v) => v.scriptId !== project.id));
    return;
  }

  const versionsPath = `users/${user.uid}/scripts/${project.id}/versions`;
  const scriptPath = `users/${user.uid}/scripts/${project.id}`;
  try {
    const versionsSnap = await getDocs(
      query(collection(db, versionsPath), where('ownerId', '==', user.uid), limit(50))
    );
    const batch = writeBatch(db);
    versionsSnap.docs.forEach((vDoc) => batch.delete(vDoc.ref));
    batch.delete(doc(db, scriptPath));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, scriptPath);
  }
}

export async function deleteScriptVersion(
  user: User | null,
  version: ScriptVersionRecord
): Promise<void> {
  if (!user || version.storageSource === 'local') {
    writeLocalVersions(readLocalVersions().filter((v) => v.id !== version.id));
    return;
  }
  const versionPath = `users/${user.uid}/scripts/${version.scriptId}/versions/${version.id}`;
  try {
    await deleteDoc(doc(db, versionPath));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, versionPath);
  }
}

export function readLocalProjects(): ScriptProjectRecord[] {
  try {
    const raw = localStorage.getItem(LOCAL_PROJECTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as ScriptProjectRecord[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function writeLocalProjects(projects: ScriptProjectRecord[]): void {
  try {
    localStorage.setItem(LOCAL_PROJECTS_KEY, JSON.stringify(projects));
  } catch {
    // ignore storage quota errors
  }
}

export function readLocalVersions(): ScriptVersionRecord[] {
  try {
    const raw = localStorage.getItem(LOCAL_VERSIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as ScriptVersionRecord[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function writeLocalVersions(versions: ScriptVersionRecord[]): void {
  try {
    localStorage.setItem(LOCAL_VERSIONS_KEY, JSON.stringify(versions));
  } catch {
    // ignore storage quota errors
  }
}
