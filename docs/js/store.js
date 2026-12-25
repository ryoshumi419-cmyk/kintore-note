// 端末内(localStorage)への保存
import { initialData, normalize } from './core.js';

const KEY = 'kintore-data';
export const store = { data: null, warning: '' };

export function load() {
  let raw = null;
  try {
    raw = localStorage.getItem(KEY);
    store.data = raw ? normalize(JSON.parse(raw)) : initialData();
  } catch {
    // 読めないデータは上書きせず、別名で残してから新しく始める
    if (raw) { try { localStorage.setItem(KEY + '-broken-' + Date.now(), raw); } catch { /* 空きなし */ } }
    store.data = initialData();
    store.warning = '保存データを読み込めませんでした。バックアップがあれば設定から復元してください';
  }
}

export function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(store.data));
    return true;
  } catch {
    return false;
  }
}

// 別のタブで変更されたら読み直す
export function onExternalChange(fn) {
  addEventListener('storage', (e) => { if (e.key === KEY) { load(); fn(); } });
}
