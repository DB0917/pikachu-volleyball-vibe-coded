import {
  Profiles,
  backupKey,
  createProfile,
  exportCode,
  importCode,
} from './profiles.js';
import { MatchBackups } from './match_backups.js';
import { setupStats } from './profile_stats.js';
import { defaultServer, downloadSave, uploadSave } from './cloud_saves.js';
import { displayId, parseSaveId } from './save_id.js';

const language = ['en', 'zh', 'ko'].indexOf(document.documentElement.lang);
const t = (en, zh, ko) => [en, zh, ko][language] || en;
const messages = {
  syncing: t(
    'Backup in progress. Try again in a moment.',
    '正在備份，請稍後再試。',
    '백업 중입니다. 잠시 후 다시 시도하세요.'
  ),
  address: t(
    'Cloud saves are not configured on this site.',
    '此網站尚未設定雲端存檔。',
    '이 사이트에는 클라우드 저장이 설정되지 않았습니다.'
  ),
  saveId: t(
    'Use 2–20 letters or numbers. Hyphens and underscores are allowed. Legacy IDs also work.',
    'ID 請用 2～20 個文字或數字，可含 - 和 _。舊版 24 碼 ID 也能使用。',
    'ID는 문자 또는 숫자 2~20자로 입력하세요. -와 _, 기존 24자리 ID도 사용할 수 있습니다.'
  ),
  idTaken: t(
    'ID already in use. Choose another ID or restore your existing backup.',
    '此 ID 已有人使用。請換一個 ID，或用「雲端還原」取回自己的備份。',
    '이미 사용 중인 ID입니다. 다른 ID를 선택하거나 기존 백업을 복원하세요.'
  ),
  credentials: t(
    'Check your backup ID and password.',
    '找不到備份或密碼有誤，請確認存檔 ID 與密碼。',
    '저장 ID와 비밀번호를 확인하세요.'
  ),
  conflict: t(
    'Version conflict. Export a local copy before restoring the latest backup.',
    '雲端版本與本機不同。請先匯出本機 Save Code，再還原最新備份。',
    '버전이 다릅니다. 로컬 코드를 내보낸 뒤 최신 백업을 복원하세요.'
  ),
  offline: t(
    'Cannot reach the save server. Check your connection.',
    '無法連上存檔伺服器，請確認網路連線。',
    '저장 서버에 연결할 수 없습니다. 네트워크 연결을 확인하세요.'
  ),
  origin: t(
    'This site is not allowed by the server.',
    '伺服器尚未允許此網站。',
    '서버에서 이 사이트를 허용하지 않습니다.'
  ),
  limit: t(
    'Busy. Try again in a minute.',
    '請求過多，請一分鐘後重試。',
    '잠시 후 다시 시도하세요.'
  ),
  full: t(
    'The save server is full.',
    '伺服器存檔空間已滿。',
    '서버 저장 공간이 부족합니다.'
  ),
  storage: t(
    'Cannot save locally. Check browser storage.',
    '本機存檔失敗，請檢查瀏覽器儲存空間與權限。',
    '브라우저 저장 공간과 권한을 확인하세요.'
  ),
  invalid: t(
    'Wrong password or invalid Save Code.',
    '密碼錯誤或 Save Code 無效。',
    '비밀번호 또는 Save Code가 올바르지 않습니다.'
  ),
  stale: t(
    'Profiles changed in another tab. Reopen Profiles.',
    '其他分頁已更新存檔，請重新開啟玩家檔案。',
    '다른 탭에서 변경됨. 프로필을 다시 여세요.'
  ),
  secure: t(
    'Save Codes require HTTPS or localhost.',
    '加密存檔需要 HTTPS 或 localhost。',
    'HTTPS 또는 localhost가 필요합니다.'
  ),
  taken: t(
    'Already in use by the other player.',
    '另一位玩家正在使用這份檔案。',
    '다른 플레이어가 사용 중입니다.'
  ),
  badName: t(
    'Enter a name of 1–16 characters.',
    '請輸入 1～16 字的名稱。',
    '이름을 1~16자로 입력하세요.'
  ),
  mismatch: t(
    'Passwords differ.',
    '兩次輸入的密碼不一致。',
    '비밀번호가 일치하지 않습니다.'
  ),
  tooLarge: t(
    'Save Code is too long.',
    '存檔超過長度限制。',
    'Save Code가 너무 깁니다.'
  ),
  saved: t('Saved on this device.', '已儲存至本機。', '기기에 저장했습니다.'),
};
const title = t('Profiles', '玩家檔案', '프로필');
const guest = t('Guest', '訪客', '게스트');
const actions = {
  create: t('Create', '建立', '생성'),
  import: t('Import', '匯入', '가져오기'),
  export: t('Export', '匯出', '내보내기'),
  remove: t('Delete', '刪除', '삭제'),
  backup: t('Cloud backup', '雲端備份', '클라우드 백업'),
  restore: t('Cloud restore', '雲端還原', '클라우드 복원'),
};

export function setupProfiles(game, pause, resume) {
  const profiles = new Profiles();
  const button = document.createElement('button');
  button.id = 'profiles-btn';
  button.className = 'btn';
  button.textContent = title;
  document.getElementById('game-dropdown').append(button);

  const dialog = document.createElement('dialog');
  dialog.id = 'profiles';
  dialog.setAttribute('aria-labelledby', 'profile-title');
  // Only static, translated labels are interpolated. User data uses textContent/value.
  dialog.innerHTML = `
    <header><strong id="profile-title">${title}</strong>
      <button type="button" id="profile-close">${t(
        'Close',
        '關閉',
        '닫기'
      )} ×</button>
    </header>
    <p id="profile-intro">${t(
      'Selections and results save locally. Back up or restore once to sync after each match until you sign out or reload.',
      '選角與戰績自動存至本機。雲端備份或還原成功後，每場結束會自動備份，直到登出或重新整理頁面。',
      '선택과 전적은 기기에 저장됩니다. 클라우드 백업 또는 복원 후 로그아웃하거나 새로고침할 때까지 매 경기 종료 시 자동 백업됩니다.'
    )}</p>
    <p id="profile-match-note" hidden>${t(
      'This match counts for the original players. Profile switches apply next match.',
      '本場戰績歸選角時的玩家，切換檔案將於下一場生效。',
      '경기 시작 시 플레이어에게 기록됩니다. 변경은 다음 경기부터 적용됩니다.'
    )}</p>
    <fieldset>
      <div class="profile-seats">
        <button type="button"></button><button type="button"></button>
      </div>
      <label id="profile-label"></label><select aria-labelledby="profile-label"></select>
      <div class="profile-actions"></div>
      <div class="profile-actions cloud-actions"></div>
      <small id="backup-time" role="status" hidden></small>
      <button type="button" id="cloud-logout" hidden>${t(
        'Sign out of cloud saves',
        '登出雲端存檔',
        '클라우드 로그아웃'
      )}</button>
      <section class="profile-stats" hidden></section>
      <form autocomplete="off">
        <label>${t(
          'Backup ID',
          '存檔 ID',
          '저장 ID'
        )}<input name="slot" required maxlength="48" autocomplete="username" autocapitalize="none" spellcheck="false" aria-describedby="slot-hint"></label>
        <small id="slot-hint" hidden>${t(
          '2–20 characters · letters, numbers, - or _ · case-insensitive',
          '2～20 字，可用中文、英文字母、數字、- 和 _，不分大小寫。',
          '2~20자 · 문자, 숫자, -, _ 사용 가능 · 대소문자 구분 없음'
        )}</small>
        <small id="slot-change" hidden>${t(
          'A new ID creates a separate backup. The original stays unchanged.',
          '更換 ID 會另存一份備份，原 ID 的備份會保留。',
          'ID를 바꾸면 새 백업이 생성되며 기존 백업도 유지됩니다.'
        )}</small>
        <label>${t(
          'Name',
          '玩家名稱',
          '이름'
        )}<input name="nickname" required maxlength="16"></label>
        <label>Save Code<textarea name="code" rows="4" required maxlength="65536" spellcheck="false"></textarea></label>
        <label>${t(
          'Password',
          '密碼',
          '비밀번호'
        )}<input name="password" type="password" required maxlength="256"></label>
        <label>${t(
          'Confirm password',
          '再次輸入密碼',
          '비밀번호 확인'
        )}<input name="repeat" type="password" required maxlength="256"></label>
        <p>${t(
          'Use at least 8 characters. Lost passwords cannot be recovered.',
          '密碼至少 8 個字元。忘記密碼將無法解開這份備份。',
          '8자 이상 입력하세요. 비밀번호는 복구할 수 없습니다.'
        )}</p>
        <button type="submit"></button>
      </form>
    </fieldset>
    <output role="status"></output>`;
  document.body.append(dialog);
  const fieldset = dialog.querySelector('fieldset');
  const seats = [...dialog.querySelectorAll('.profile-seats button')];
  const select = dialog.querySelector('select');
  const status = dialog.querySelector('output');
  const showStats = setupStats(dialog.querySelector('.profile-stats'));
  const form = dialog.querySelector('form');
  const { nickname, code, password, repeat, slot } = form.elements;
  const submit = form.querySelector('[type="submit"]');
  const slotHint = form.querySelector('#slot-hint');
  const slotChange = form.querySelector('#slot-change');
  const backupTime = dialog.querySelector('#backup-time');
  const logout = dialog.querySelector('#cloud-logout');
  const buttons = {};
  let side = 0;
  let mode;
  let server;
  let backupLink;
  let busy = false;
  const backups = new MatchBackups(profiles, (id) => {
    if (profiles.active(side)?.id === id) refreshCloud();
  });
  window.addEventListener('online', () => backups.reconnect());

  function refreshCloud() {
    const profile = profiles.active(side);
    const link = profiles.links[profile?.id];
    const session = backups.session(profile?.id);
    const saving = Boolean(session?.saving);
    buttons.backup.disabled = !profile || saving;
    buttons.restore.disabled = saving;
    buttons.remove.disabled = !profile || saving || inMatch(profile.id);
    logout.hidden = Boolean(mode) || !session?.key;
    logout.disabled = saving;
    backupTime.hidden = !link || Boolean(mode);
    if (backupTime.hidden) return;
    let state = t('Auto backup off', '自動備份未啟用', '자동 백업 꺼짐');
    if (saving) state = t('Syncing…', '雲端備份中…', '백업 중…');
    else if (session?.error) {
      state =
        t('Saved locally only. ', '僅存於本機。', '기기에만 저장됨. ') +
        (messages[session.error] || messages.storage);
    } else if (session?.key)
      state = t('Auto backup on', '自動備份已啟用', '자동 백업 켜짐');
    backupTime.textContent =
      displayId(link.id) +
      ' · ' +
      state +
      ' · ' +
      t('Last backup ', '上次備份 ', '마지막 백업 ') +
      new Date(link.savedAt).toLocaleString();
  }

  logout.onclick = () => {
    backups.logout(profiles.active(side).id);
    status.textContent = '';
    refreshCloud();
  };

  function updatingBackup() {
    if (!backupLink) return false;
    try {
      return (
        parseSaveId(slot.value).toLowerCase() === backupLink.id.toLowerCase()
      );
    } catch {
      return false;
    }
  }

  function refreshBackup() {
    const updating = updatingBackup();
    const signedIn =
      updating && Boolean(backups.session(profiles.active(side).id)?.key);
    password.parentElement.hidden = password.disabled = signedIn;
    form.querySelector('p').hidden = signedIn;
    if (signedIn) password.value = '';
    slotHint.hidden = updating;
    slotChange.hidden = !backupLink || updating;
    password.autocomplete = updating ? 'current-password' : 'new-password';
    submit.textContent = updating
      ? t('Update backup', '更新雲端備份', '백업 업데이트')
      : t('Create backup', '建立雲端備份', '백업 생성');
  }

  slot.oninput = () => {
    status.textContent = '';
    if (mode === 'backup') refreshBackup();
  };

  function setMode(next) {
    mode = next;
    form.reset();
    status.textContent = '';
    form.hidden = !mode;
    const profile = profiles.active(side);
    const previous = profile && profiles.links[profile.id];
    const cloud = mode === 'backup' || mode === 'restore';
    server = cloud ? defaultServer(previous?.origin) : '';
    const link = !cloud || previous?.origin === server ? previous : null;
    backupLink = mode === 'backup' ? link : null;
    const receipt = mode === 'receipt';
    const createPassword = mode === 'export' || mode === 'backup';
    showStats(mode ? null : profile);
    refreshCloud();
    dialog.querySelector('#profile-intro').hidden = cloud;
    slotHint.hidden = slotChange.hidden = true;
    if (cloud && link) slot.value = displayId(link.id);
    slot.readOnly = receipt;
    for (const [name, btn] of Object.entries(buttons))
      btn.setAttribute('aria-pressed', name === mode);
    for (const [input, visible] of [
      [nickname, mode === 'create'],
      [code, mode === 'import' || mode === 'copy'],
      [slot, cloud || receipt],
      [password, cloud || mode === 'import' || mode === 'export'],
      [repeat, mode === 'export'],
    ]) {
      input.disabled = !visible;
      input.parentElement.hidden = !visible;
    }
    password.autocomplete = createPassword
      ? 'new-password'
      : 'current-password';
    password.minLength = createPassword ? 8 : 1;
    repeat.autocomplete = 'new-password';
    code.readOnly = mode === 'copy';
    form.querySelector('p').hidden = !createPassword;
    const labels = {
      ...actions,
      restore: t('Download and restore', '下載並還原', '다운로드 및 복원'),
      receipt: t('Copy backup ID', '複製存檔 ID', '저장 ID 복사'),
      copy: t('Copy Save Code', '複製 Save Code', '코드 복사'),
    };
    submit.textContent = labels[mode] || '';
    if (mode === 'backup') refreshBackup();
    if (mode && !busy) {
      if (cloud && link && !password.disabled) password.focus();
      else form.querySelector('input:enabled,textarea:enabled').focus();
    }
  }

  function render() {
    setMode(null);
    seats.forEach((btn, i) => {
      btn.textContent = i + 1 + 'P  ' + (profiles.active(i)?.name || guest);
      btn.setAttribute('aria-pressed', i === side);
    });
    dialog.querySelector('#profile-label').textContent =
      side + 1 + 'P · ' + t('Local profile', '本機檔案', '로컬 프로필');
    select.replaceChildren(new Option(guest, ''));
    for (const p of profiles.list) {
      const option = new Option(
        p.name + ' · ' + new Date(p.updated).toLocaleString(),
        p.id
      );
      option.disabled = profiles.seats[1 - side] === p.id;
      select.add(option);
    }
    select.value = profiles.seats[side] || '';
    buttons.export.disabled = !profiles.active(side);
  }

  function inMatch(id) {
    return game.matchStats?.sides.some((player) => player.id === id);
  }

  function update(action) {
    try {
      action();
      render();
      status.textContent = messages.saved;
    } catch (error) {
      select.value = profiles.seats[side] || '';
      status.textContent = messages[error.message] || messages.storage;
    }
  }

  seats.forEach(
    (btn, i) =>
      (btn.onclick = () => {
        side = i;
        render();
      })
  );
  select.onchange = () =>
    update(() =>
      profiles.assign(
        side,
        profiles.list.find((p) => p.id === select.value)
      )
    );
  for (const [name, label] of Object.entries(actions)) {
    const btn = document.createElement('button');
    buttons[name] = btn;
    btn.type = 'button';
    btn.textContent = label;
    btn.onclick = () => {
      if (name !== 'remove') return setMode(mode === name ? null : name);
      if (
        confirm(
          t(
            'Delete this local profile?',
            '確定刪除此本機檔案？',
            '기기에서 삭제할까요?'
          ) +
            '\n' +
            profiles.active(side).name
        )
      ) {
        update(() => {
          const id = profiles.active(side).id;
          profiles.remove(side);
          backups.logout(id);
        });
      }
    };
    const cloud = name === 'backup' || name === 'restore';
    dialog
      .querySelector(cloud ? '.cloud-actions' : '.profile-actions')
      .append(btn);
  }

  async function backup() {
    const profile = profiles.active(side);
    const updating = updatingBackup();
    const key =
      (updating && backups.session(profile.id)?.key) ||
      (await backupKey(password.value));
    const link = await uploadSave(
      server,
      slot.value,
      key,
      profile,
      updating ? backupLink.revision : 0
    );
    setMode('receipt');
    slot.value = displayId(link.id);
    try {
      profiles.linkBackup(profile, link);
      backups.login(profile.id, key);
      status.textContent = t(
        'Backup saved. Auto backup is on for this tab.',
        '備份完成。此分頁已啟用每場自動備份。',
        '백업 완료. 이 탭에서 매 경기 자동 백업됩니다.'
      );
    } catch {
      status.textContent = t(
        'Uploaded, but the link could not be saved locally. Copy this ID.',
        '已上傳，但本機無法記住連結。請複製存檔 ID。',
        '업로드 성공. 기기에 연결을 저장할 수 없습니다. ID를 복사하세요.'
      );
    }
  }

  form.onsubmit = async (event) => {
    event.preventDefault();
    if (busy) return;
    if (mode === 'create')
      return update(() => profiles.assign(side, createProfile(nickname.value)));
    if (mode === 'copy' || mode === 'receipt') {
      const field = mode === 'copy' ? code : slot;
      field.select();
      try {
        await navigator.clipboard.writeText(field.value);
        status.textContent = t('Copied.', '已複製。', '복사했습니다.');
      } catch {
        status.textContent = t(
          'Copy the selected code manually.',
          '請手動複製選取的內容。',
          '선택한 코드를 직접 복사하세요.'
        );
      }
      return;
    }
    busy = fieldset.disabled = true;
    status.textContent = '…';
    try {
      if (!repeat.disabled && password.value !== repeat.value)
        throw Error('mismatch');
      if (mode === 'backup') {
        await backup();
        return;
      }
      if (mode === 'export') {
        const result = await exportCode(profiles.active(side), password.value);
        setMode('copy');
        code.value = result;
      } else {
        const { profile: p, link } =
          mode === 'restore'
            ? await downloadSave(server, slot.value, password.value)
            : {
                profile: await importCode(code.value, password.value),
                link: null,
              };
        const old = profiles.list.find((item) => item.id === p.id);
        if (profiles.seats[1 - side] === p.id) throw Error('taken');
        if (backups.session(p.id)?.saving) throw Error('syncing');
        if (inMatch(p.id)) {
          status.textContent = t(
            'Finish the match before replacing this profile.',
            '請在比賽結束後再覆蓋參賽檔案。',
            '경기 종료 후 프로필을 교체하세요.'
          );
          return;
        }
        status.textContent = '';
        if (
          old &&
          !confirm(
            t(
              'Replace local save?',
              '覆蓋現有的本機存檔？',
              '로컬 저장을 덮어쓸까요?'
            ) +
              '\n' +
              old.name +
              ' · ' +
              new Date(old.updated).toLocaleString() +
              '\n→ ' +
              p.name +
              ' · ' +
              new Date(p.updated).toLocaleString()
          )
        )
          return;
        const key = link ? await backupKey(password.value) : null;
        update(() => {
          profiles.assign(side, p, link);
          if (link) backups.login(p.id, key);
          else backups.logout(p.id);
        });
      }
    } catch (error) {
      status.textContent = messages[error.message] || messages.invalid;
    } finally {
      busy = fieldset.disabled = false;
      password.value = repeat.value = '';
      if (mode === 'copy' || mode === 'receipt') {
        const field = mode === 'copy' ? code : slot;
        field.focus();
        field.select();
      }
      if (status.textContent) status.scrollIntoView({ block: 'nearest' });
    }
  };

  function load() {
    try {
      profiles.load();
      backups.reconcile();
      return true;
    } catch {
      return false;
    }
  }
  load();
  game.profiles = profiles;
  function persist(action) {
    try {
      action();
    } catch (error) {
      alert(messages[error.message] || messages.storage);
    }
  }
  game.saveSelections = (choices) => persist(() => profiles.remember(choices));
  game.saveMatch = (match, scores, target) =>
    persist(() => backups.finishMatch(match, scores, target));
  button.onclick = () => {
    pause();
    for (const keyboard of game.keyboardArray) keyboard.unsubscribe();
    const loaded = load();
    dialog.querySelector('#profile-match-note').hidden = !game.matchStats;
    render();
    if (!loaded) status.textContent = messages.storage;
    dialog.showModal();
  };
  dialog.onkeydown = (event) => event.stopPropagation();
  dialog.oncancel = (event) => {
    if (busy) event.preventDefault();
  };
  dialog.querySelector('#profile-close').onclick = () => {
    if (!busy) dialog.close();
  };
  dialog.onclose = () => {
    setMode(null);
    if (game.state === game.selectPlayers) profiles.restore(game.choices, true);
    for (const keyboard of game.keyboardArray) keyboard.subscribe();
    resume();
  };
}
