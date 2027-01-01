import { Profiles, createProfile, exportCode, importCode } from './profiles.js';
import { setupStats } from './profile_stats.js';
import {
  checkServer,
  defaultServer,
  displayId,
  downloadSave,
  newSaveId,
  serverOrigin,
  uploadSave,
} from './cloud_saves.js';

const language = ['en', 'zh', 'ko'].indexOf(document.documentElement.lang);
const t = (en, zh, ko) => [en, zh, ko][language] || en;
const messages = {
  address: t(
    'Enter an HTTPS server URL or local address.',
    '請填入 HTTPS 伺服器網址或本機位址。',
    'HTTPS 또는 로컬 서버 주소를 입력하세요.'
  ),
  saveId: t(
    'Check your backup ID.',
    '請檢查存檔 ID，需為 24 碼。',
    '저장 ID를 확인하세요.'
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
    'Cannot reach the save server. Check the URL and connection.',
    '無法連上存檔伺服器，請確認網址與連線。',
    '저장 서버 주소와 연결을 확인하세요.'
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
      'Selections and results autosave here. Back up manually to transfer your profile.',
      '選角與戰績自動存至本機。換裝置前，請手動備份至雲端或匯出 Save Code。',
      '선택과 전적은 기기에 자동 저장됩니다. 기기를 바꾸기 전에 클라우드에 백업하거나 코드를 내보내세요.'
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
      <small id="backup-time" hidden></small>
      <section class="profile-stats" hidden></section>
      <form autocomplete="off">
        <div id="server-settings">
          <label for="server-url">${t(
            'Save server',
            '存檔伺服器',
            '저장 서버'
          )}</label>
          <div class="server-address">
            <input id="server-url" name="address" type="url" required placeholder="https://pv-saves.example.workers.dev" spellcheck="false">
            <button type="button" id="test-server">${t(
              'Test',
              '測試連線',
              '연결 테스트'
            )}</button>
          </div>
        </div>
        <label>${t(
          'Backup ID',
          '存檔 ID',
          '저장 ID'
        )}<input name="slot" required maxlength="48" spellcheck="false" placeholder="XXXXXX-XXXXXX-XXXXXX-XXXXXX"></label>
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
  const { nickname, code, password, repeat, address, slot } = form.elements;
  const submit = form.querySelector('[type="submit"]');
  const testServer = dialog.querySelector('#test-server');
  const backupTime = dialog.querySelector('#backup-time');
  const buttons = {};
  let side = 0;
  let mode;
  let backupRevision = 0;
  let busy = false;

  function setMode(next, server) {
    mode = next;
    form.reset();
    status.textContent = '';
    form.hidden = !mode;
    const profile = profiles.active(side);
    const previous = profile && profiles.links[profile.id];
    const cloud = mode === 'backup' || mode === 'restore';
    if (cloud) {
      address.value = server ?? defaultServer(previous?.origin);
    }
    // A revision belongs to one database. First backup to a different
    // server gets its own ID, leaving the previous copy intact.
    const link = !cloud || previous?.origin === address.value ? previous : null;
    backupRevision = link?.revision || 0;
    const receipt = mode === 'receipt';
    const createPassword = mode === 'export' || (mode === 'backup' && !link);
    showStats(mode ? null : profile);
    backupTime.hidden = !link || Boolean(mode);
    if (link)
      backupTime.textContent =
        t('Last backup · ', '上次備份 · ', '마지막 백업 · ') +
        new Date(link.savedAt).toLocaleString();
    dialog.querySelector('#profile-intro').hidden = cloud;
    dialog.querySelector('#server-settings').hidden = address.disabled = !cloud;
    testServer.disabled = !cloud;
    if (cloud) {
      slot.value = link
        ? displayId(link.id)
        : mode === 'backup'
        ? displayId(newSaveId())
        : '';
    }
    slot.readOnly = mode === 'backup' || receipt;
    for (const [name, btn] of Object.entries(buttons))
      btn.setAttribute('aria-pressed', name === mode);
    for (const [input, visible] of [
      [nickname, mode === 'create'],
      [code, mode === 'import' || mode === 'copy'],
      [slot, cloud || receipt],
      [password, cloud || mode === 'import' || mode === 'export'],
      [repeat, createPassword],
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
      backup: link
        ? t('Update backup', '更新雲端備份', '백업 업데이트')
        : t('Upload encrypted save', '上傳加密備份', '암호화 백업 업로드'),
      restore: t('Download and restore', '下載並還原', '다운로드 및 복원'),
      receipt: t('Copy backup ID', '複製存檔 ID', '저장 ID 복사'),
      copy: t('Copy Save Code', '複製 Save Code', '코드 복사'),
    };
    submit.textContent = labels[mode] || '';
    if (mode && !busy)
      form.querySelector('input:enabled,textarea:enabled').focus();
  }

  function refreshServer() {
    const endpoint = serverOrigin(address.value);
    const previous = profiles.links[profiles.active(side)?.id];
    const reuse = previous && endpoint === previous.origin;
    if (mode === 'backup' && Boolean(reuse) !== Boolean(backupRevision)) {
      setMode('backup', endpoint);
      return false;
    }
    address.value = endpoint;
    return true;
  }

  address.onchange = () => {
    try {
      refreshServer();
      status.textContent = '';
    } catch {
      status.textContent = messages.address;
    }
  };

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
    const active = profiles.active(side);
    buttons.export.disabled = buttons.backup.disabled = !active;
    buttons.remove.disabled = !active || inMatch(active.id);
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
        update(() => profiles.remove(side));
      }
    };
    const cloud = name === 'backup' || name === 'restore';
    dialog
      .querySelector(cloud ? '.cloud-actions' : '.profile-actions')
      .append(btn);
  }

  testServer.onclick = async () => {
    if (busy) return;
    busy = fieldset.disabled = true;
    status.textContent = '…';
    try {
      address.value = await checkServer(address.value);
      status.textContent = t(
        'Connected.',
        '存檔伺服器連線成功。',
        '연결되었습니다.'
      );
    } catch (error) {
      status.textContent = messages[error.message] || messages.offline;
    } finally {
      busy = fieldset.disabled = false;
      status.scrollIntoView({ block: 'nearest' });
    }
  };

  async function backup() {
    if (!refreshServer()) return;
    const profile = profiles.active(side);
    const link = await uploadSave(
      address.value,
      slot.value,
      password.value,
      profile,
      backupRevision
    );
    setMode('receipt');
    slot.value = displayId(link.id);
    try {
      profiles.linkBackup(profile, link);
      status.textContent = t(
        'Backup saved. Keep this ID and your password.',
        '備份完成。換裝置時請使用這組 ID 和密碼還原。',
        '백업 완료. ID와 비밀번호를 보관하세요.'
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
            ? await downloadSave(address.value, slot.value, password.value)
            : {
                profile: await importCode(code.value, password.value),
                link: null,
              };
        const old = profiles.list.find((item) => item.id === p.id);
        if (profiles.seats[1 - side] === p.id) throw Error('taken');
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
        update(() => profiles.assign(side, p, link));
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
    persist(() => profiles.finishMatch(match, scores, target));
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
