import { uploadSave } from './cloud_saves.js';

// Sessions follow the original player, never a seat or a display name.
// A profile may change seats or be reloaded from storage during an upload.
export class MatchBackups {
  constructor(profiles, notify, upload = uploadSave) {
    this.profiles = profiles;
    this.notify = notify;
    this.upload = upload;
    this.sessions = new Map();
  }

  login(id, key) {
    this.sessions.set(id, { key, link: this.profiles.links[id] });
  }

  logout(id) {
    this.sessions.delete(id);
  }

  reconcile() {
    for (const id of this.sessions.keys()) this.session(id);
  }

  session(id) {
    const current = this.sessions.get(id);
    if (!current) return;
    const link = this.profiles.links[id];
    if (
      !link ||
      link.origin !== current.link.origin ||
      link.id !== current.link.id ||
      link.revision !== current.link.revision ||
      link.savedAt !== current.link.savedAt
    ) {
      this.logout(id);
      return;
    }
    return current;
  }

  finishMatch(match, scores, target) {
    const changed = this.profiles.finishMatch(match, scores, target);
    for (const profile of changed) {
      const session = this.session(profile.id);
      if (!session?.key) continue;
      session.pending = profile;
      this.flush(profile.id);
    }
  }

  reconnect() {
    for (const [id, session] of this.sessions) {
      if (session.error === 'offline') this.flush(id);
    }
  }

  async flush(id) {
    const session = this.session(id);
    if (!session?.pending || session.saving || !session.key) return;
    session.saving = true;
    session.error = null;
    this.notify(id);
    try {
      // Each snapshot includes earlier results. Never race two writes using
      // the same revision, even if a second match ends while offline.
      while (session.pending && this.session(id) === session) {
        const profile = session.pending;
        const { origin, id: slot, revision } = session.link;
        const link = await this.upload(
          origin,
          slot,
          session.key,
          profile,
          revision
        );
        if (this.session(id) !== session) return;
        this.profiles.linkBackup(profile, link);
        session.link = link;
        if (profile === session.pending) session.pending = null;
      }
    } catch (error) {
      session.error = error.message || 'storage';
      if (!['offline', 'limit'].includes(session.error)) {
        session.key = null;
        session.pending = null;
      }
    } finally {
      session.saving = false;
      this.notify(id);
    }
  }
}
