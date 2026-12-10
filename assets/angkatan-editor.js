/* ==========================================================================
   Jetro Hub — Angkatan editor
   Owner/admin/maintainer only. Edits are stored in Supabase
   (public.angkatan_state) and photos in the private Storage bucket.
   ========================================================================== */

(function () {
  "use strict";

  const API = window.JetroAngkatan;
  if (!API) return;

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
  const esc = (value) =>
    String(value == null ? "" : value).replace(/[&<>"']/g, (character) => {
      switch (character) {
        case "&":
          return "&amp;";
        case "<":
          return "&lt;";
        case ">":
          return "&gt;";
        case '"':
          return "&quot;";
        default:
          return "&#39;";
      }
    });
  const safeColor = (value) =>
    /^#[0-9a-f]{3,8}$/i.test(String(value || "")) ? value : "#0f766e";
  const lines = (value) =>
    String(value || "")
      .split(/[\n;]+/)
      .map((item) => item.trim())
      .filter(Boolean);
  const parsePositions = (value) =>
    lines(value).map((title) => ({ title, scope: "custom" }));
  const memberPositionsText = (member) =>
    (member.positions || [])
      .map((position) => (typeof position === "string" ? position : position?.title || ""))
      .filter(Boolean)
      .join("\n");
  const formatTime = (value) => {
    if (!value) return "—";
    try {
      return new Date(value).toLocaleString("id-ID", {
        day: "2-digit",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      });
    } catch (error) {
      return "—";
    }
  };
  const palette = [
    "#2f6fb0",
    "#0f766e",
    "#b07d10",
    "#a34d3f",
    "#4f63b8",
    "#3b7a57",
    "#8a623f",
    "#6f5a8a",
    "#c06a3c",
  ];

  const state = {
    open: false,
    tab: "cohort",
    newCohort: false,
    editingDivisionId: null,
    newDivision: false,
    editingMemberId: null,
    newMember: false,
    photoFile: null,
    removePhoto: false,
    memberQuery: "",
    bulk: [],
    bulkBusy: false,
    busy: false,
  };

  let dialog = null;
  let body = null;
  let statusEl = null;
  let titleEl = null;
  let subtitleEl = null;
  let bulkSeq = 0;

  /* ----------------------------------------------------------------------
     Utilities
     ---------------------------------------------------------------------- */

  const currentCohort = () => API.cohort || API.data.cohorts[0] || null;
  const isCurrent = (cohort) => cohort && currentCohort() && cohort.id === currentCohort().id;

  function setStatus(text, tone) {
    if (!statusEl) return;
    statusEl.textContent = text;
    statusEl.className = "ed-status" + (tone ? ` is-${tone}` : "");
  }

  function statusForError(error) {
    const message = error && error.message ? error.message : "Terjadi kesalahan.";
    if (/angkatan_state|404|42P01/i.test(message)) {
      return `${message} Jalankan migration 21_angkatan_state.sql lalu coba lagi.`;
    }
    if (/storage|bucket|403|row-level/i.test(message)) {
      return `${message} Pastikan migration 20_angkatan_storage.sql sudah dijalankan dan akunmu punya akses edit.`;
    }
    return message;
  }

  function memberName(member) {
    return member ? member.name : "";
  }

  function findMember(id) {
    const cohort = currentCohort();
    return cohort ? cohort.members.find((member) => member.id === id) || null : null;
  }

  function findDivision(id) {
    const cohort = currentCohort();
    return cohort ? cohort.divisions.find((division) => division.id === id) || null : null;
  }

  function cohortDateLabel(cohort) {
    return `${cohort.name || "Angkatan"} · ${cohort.year || "—"}`;
  }

  function cohortOptions(selectedId, includeFallback) {
    const options = API.data.cohorts
      .slice()
      .sort((a, b) => (a.year || 0) - (b.year || 0))
      .map(
        (cohort) =>
          `<option value="${esc(cohort.id)}"${cohort.id === selectedId ? " selected" : ""}>${esc(
            cohortDateLabel(cohort)
          )}${cohort.available ? "" : " · data menyusul"}</option>`
      )
      .join("");
    if (includeFallback && !API.data.cohorts.some((cohort) => cohort.id === selectedId)) {
      return `<option value="${esc(selectedId)}" selected>Angkatan baru · ${esc(selectedId)}</option>${options}`;
    }
    return options;
  }

  function memberOptions(selectedId, emptyLabel) {
    const cohort = currentCohort();
    if (!cohort) return "";
    const sorted = cohort.members
      .slice()
      .sort((a, b) => (a.name || "").localeCompare(b.name || "", "id"));
    return (
      (emptyLabel ? `<option value="">${esc(emptyLabel)}</option>` : "") +
      sorted
        .map(
          (member) =>
            `<option value="${esc(member.id)}"${member.id === selectedId ? " selected" : ""}>${esc(
              member.name
            )}${member.divisionId ? ` · ${esc(findDivision(member.divisionId)?.name || "")}` : ""}</option>`
        )
        .join("")
    );
  }

  function divisionOptions(selectedId, emptyLabel) {
    const cohort = currentCohort();
    if (!cohort) return "";
    return (
      (emptyLabel ? `<option value="">${esc(emptyLabel)}</option>` : "") +
      cohort.divisions
        .map(
          (division) =>
            `<option value="${esc(division.id)}"${division.id === selectedId ? " selected" : ""}>${esc(
              division.name
            )}</option>`
        )
        .join("")
    );
  }

  function memberOptionList() {
    const cohort = currentCohort();
    if (!cohort) return [];
    return cohort.members
      .slice()
      .sort((a, b) => (a.name || "").localeCompare(b.name || "", "id"))
      .map((member) => ({
        value: member.id,
        label: member.name,
        meta: `${member.idJetro || "tanpa Roadster"}${member.divisionId ? ` · ${findDivision(member.divisionId)?.name || ""}` : ""}`,
      }));
  }

  function divisionOptionList() {
    const cohort = currentCohort();
    return (cohort?.divisions || []).map((division) => ({
      value: division.id,
      label: division.name,
      meta: `${division.memberIds.length} anggota`,
    }));
  }

  function cohortOptionList() {
    return API.data.cohorts
      .slice()
      .sort((a, b) => (a.year || 0) - (b.year || 0))
      .map((cohort) => ({
        value: cohort.id,
        label: `${cohort.year} — ${cohort.name}`,
        meta: cohort.available ? `${cohort.members.length} anggota · ${cohort.divisions.length} divisi` : "data menyusul",
      }));
  }

  function searchSelect(config) {
    const {
      name,
      value,
      options,
      placeholder,
      multiple,
      emptyLabel,
      action,
      bulkId,
      ariaLabel,
    } = config;
    const selectedValues = new Set(
      multiple ? (Array.isArray(value) ? value : value ? [value] : []) : value ? [String(value)] : []
    );
    const findOption = (id) => options.find((option) => String(option.value) === String(id));
    let selectedLabel = placeholder || "Pilih…";
    if (multiple) {
      const selected = Array.from(selectedValues).map(findOption).filter(Boolean);
      if (selected.length === 1) selectedLabel = selected[0].label;
      else if (selected.length === 2) selectedLabel = `${selected[0].label}, ${selected[1].label}`;
      else if (selected.length > 2) selectedLabel = `${selected.length} dipilih`;
    } else if (value) {
      selectedLabel = findOption(value)?.label || placeholder || "Pilih…";
    }
    const optionMarkup = [
      !multiple && emptyLabel
        ? `<button type="button" class="ss-option${selectedValues.size ? "" : " is-selected"}" data-value="" role="option" aria-selected="${selectedValues.size ? "false" : "true"}"><span>${esc(
            emptyLabel
          )}</span><span class="ss-check">✓</span></button>`
        : "",
      ...options.map((option) => {
        const selected = selectedValues.has(String(option.value));
        return `<button type="button" class="ss-option${selected ? " is-selected" : ""}" data-value="${esc(
          option.value
        )}" role="option" aria-selected="${selected ? "true" : "false"}"><span>${esc(option.label)}${
          option.meta ? `<small>${esc(option.meta)}</small>` : ""
        }</span><span class="ss-check">✓</span></button>`;
      }),
    ].join("");
    const hiddenInputs = multiple
      ? Array.from(selectedValues)
          .map((id) => `<input type="hidden" name="${esc(name)}" value="${esc(id)}">`)
          .join("")
      : `<input type="hidden" name="${esc(name)}" value="${esc(value || "")}">`;
    return `<div class="ss${multiple ? " ss-multi" : ""}" data-ss data-ss-name="${esc(name)}" data-ss-action="${esc(
      action || ""
    )}" data-bulk-id="${esc(bulkId || "")}" data-ss-placeholder="${esc(placeholder || "Pilih…")}">
      <button type="button" class="ss-trigger" aria-haspopup="listbox" aria-expanded="false" aria-label="${esc(
        ariaLabel || placeholder || name
      )}"><span class="ss-value">${esc(selectedLabel)}</span><span class="ss-caret" aria-hidden="true">⌄</span></button>
      <div class="ss-pop" hidden>
        <div class="ss-search-wrap"><input type="search" class="ss-search" placeholder="Cari…" autocomplete="off" aria-label="Cari pilihan"></div>
        <div class="ss-list" role="listbox">${optionMarkup}</div>
        <div class="ss-empty" hidden>Tidak ada hasil.</div>
      </div>
      <span class="ss-hidden">${hiddenInputs}</span>
    </div>`;
  }

  function updateSearchSelect(el) {
    const multi = el.classList.contains("ss-multi");
    const name = el.dataset.ssName;
    const hiddenWrap = $(".ss-hidden", el);
    const values = multi
      ? Array.from(hiddenWrap.querySelectorAll(`input[name="${CSS.escape(name)}"]`)).map((input) => input.value)
      : [hiddenWrap.querySelector(`input[name="${CSS.escape(name)}"]`)?.value || ""];
    const selectedSet = new Set(values.filter(Boolean));
    $$(".ss-option", el).forEach((option) => {
      const selected = selectedSet.has(option.dataset.value);
      option.classList.toggle("is-selected", selected);
      option.setAttribute("aria-selected", selected ? "true" : "false");
    });
    const label = $(".ss-value", el);
    if (!label) return;
    const options = $$(".ss-option", el);
    const picked = values
      .filter(Boolean)
      .map((id) => options.find((option) => option.dataset.value === id))
      .filter(Boolean);
    if (multi) {
      if (!picked.length) label.textContent = el.dataset.ssPlaceholder || "Pilih…";
      else if (picked.length === 1) label.textContent = picked[0].querySelector("span")?.childNodes[0]?.textContent || "1 dipilih";
      else if (picked.length === 2) {
        label.textContent = `${picked[0].querySelector("span")?.childNodes[0]?.textContent || ""}, ${
          picked[1].querySelector("span")?.childNodes[0]?.textContent || ""
        }`;
      } else label.textContent = `${picked.length} dipilih`;
    } else {
      label.textContent = picked[0]?.querySelector("span")?.childNodes[0]?.textContent || el.dataset.ssPlaceholder || "Pilih…";
    }
  }

  function initSearchSelects(root = dialog) {
    if (!root) return;
    $$("[data-ss]", root).forEach((el) => {
      if (!el.dataset.ssPlaceholder) el.dataset.ssPlaceholder = $(".ss-value", el)?.textContent || "Pilih…";
      updateSearchSelect(el);
    });
  }

  function closeSearchSelects(root = dialog) {
    if (!root) return;
    $$(".ss-pop", root).forEach((pop) => {
      pop.hidden = true;
      const trigger = pop.parentElement?.querySelector(".ss-trigger");
      trigger?.setAttribute("aria-expanded", "false");
    });
  }

  function openSearchSelect(el) {
    if (!el) return;
    closeSearchSelects(el.closest(".ed-dialog") || dialog);
    const pop = $(".ss-pop", el);
    const trigger = $(".ss-trigger", el);
    if (!pop || !trigger) return;
    pop.hidden = false;
    trigger.setAttribute("aria-expanded", "true");
    const search = $(".ss-search", el);
    if (search) {
      search.value = "";
      $$(".ss-option", el).forEach((option) => {
        option.hidden = false;
      });
      const empty = $(".ss-empty", el);
      if (empty) empty.hidden = true;
      setTimeout(() => search.focus(), 0);
    }
  }

  function selectSearchOption(el, option) {
    if (!el || !option) return;
    const multi = el.classList.contains("ss-multi");
    const name = el.dataset.ssName;
    const hiddenWrap = $(".ss-hidden", el);
    const value = option.dataset.value || "";
    if (multi) {
      const existing = Array.from(hiddenWrap.querySelectorAll(`input[name="${CSS.escape(name)}"]`));
      const match = existing.find((input) => input.value === value);
      if (match) match.remove();
      else if (value) {
        const input = document.createElement("input");
        input.type = "hidden";
        input.name = name;
        input.value = value;
        hiddenWrap.append(input);
      }
      updateSearchSelect(el);
      handleSearchSelectChange(el, value);
      return;
    }
    const input = hiddenWrap.querySelector(`input[name="${CSS.escape(name)}"]`);
    if (input) input.value = value;
    updateSearchSelect(el);
    closeSearchSelects(el.closest(".ed-dialog") || dialog);
    handleSearchSelectChange(el, value);
  }

  function handleSearchSelectChange(el, value) {
    const action = el.dataset.ssAction;
    if (action === "switch-cohort" && value) {
      API.setCohort(value, { silent: true });
      resetEditing();
      state.newCohort = false;
      render();
      return;
    }
    if (action === "bulk-assign") {
      const item = state.bulk.find((entry) => entry.id === el.dataset.bulkId);
      if (item) {
        item.memberId = value;
        renderPhotosTab();
      }
    }
  }

  function filterSearchOptions(input) {
    const el = input.closest("[data-ss]");
    if (!el) return;
    const query = input.value.trim().toLowerCase();
    let visible = 0;
    $$(".ss-option", el).forEach((option) => {
      const text = option.textContent.toLowerCase();
      const show = !query || text.includes(query);
      option.hidden = !show;
      if (show) visible += 1;
    });
    const empty = $(".ss-empty", el);
    if (empty) empty.hidden = visible > 0;
  }

  function nextCohortDraft() {
    const cohorts = API.data.cohorts;
    const maxYear = Math.max(...cohorts.map((cohort) => Number(cohort.year) || 0), new Date().getFullYear());
    const year = maxYear + 1;
    const usedBatches = new Set(cohorts.filter((cohort) => cohort.year === year).map((cohort) => cohort.batch));
    let batch = 1;
    while (usedBatches.has(batch)) batch += 1;
    const id = API.uniqueId(`${year}-b${batch}`, new Set(cohorts.map((cohort) => cohort.id)));
    return {
      id,
      year,
      batch,
      name: `Batch ${batch}`,
      title: `JET Roadster Batch ${batch}`,
      period: `${year} – ${year + 1}`,
      status: "planned",
      statusLabel: "Persiapan",
      available: true,
      description: "",
      sourceLabel: "",
      media: { bucket: "jetro-angkatan", prefix: id },
      leadership: { ketuaId: null, wakilIds: [] },
      divisions: [],
      members: [],
      notes: [],
    };
  }

  function nextDivisionColor() {
    const cohort = currentCohort();
    return palette[(cohort?.divisions.length || 0) % palette.length];
  }

  /* ----------------------------------------------------------------------
     Dialog shell
     ---------------------------------------------------------------------- */

  function ensureDialog() {
    if (dialog) return;
    dialog = document.createElement("dialog");
    dialog.className = "ed-dialog";
    dialog.id = "angkatanEditor";
    dialog.setAttribute("aria-labelledby", "edTitle");
    dialog.innerHTML = `<div class="ed-shell">
      <header class="ed-head">
        <div><div class="eyebrow">Kelola arsip</div><h2 id="edTitle">Angkatan</h2><p id="edSubtitle">Data, divisi, anggota, dan foto.</p></div>
        <button class="ed-close" type="button" data-ed-close aria-label="Tutup editor">×</button>
      </header>
      <nav class="ed-tabs" role="tablist" aria-label="Bagian editor">
        <button class="ed-tab" type="button" data-ed-tab="cohort" role="tab">Angkatan</button>
        <button class="ed-tab" type="button" data-ed-tab="divisions" role="tab">Divisi</button>
        <button class="ed-tab" type="button" data-ed-tab="members" role="tab">Anggota</button>
        <button class="ed-tab" type="button" data-ed-tab="photos" role="tab">Foto</button>
        <button class="ed-tab" type="button" data-ed-tab="data" role="tab">Data</button>
      </nav>
      <div class="ed-body" id="edBody"></div>
      <footer class="ed-foot">
        <span class="ed-status" id="edStatus">Perubahan disimpan ke Supabase.</span>
        <div class="ed-foot-actions">
          <button class="ed-btn" type="button" data-ed-close>Selesai</button>
          <button class="ed-btn primary" type="button" data-ed-action="save">Simpan sekarang</button>
        </div>
      </footer>
    </div>`;
    document.body.append(dialog);
    body = $("#edBody", dialog);
    statusEl = $("#edStatus", dialog);
    titleEl = $("#edTitle", dialog);
    subtitleEl = $("#edSubtitle", dialog);
    bindDialog();
  }

  function bindDialog() {
    dialog.addEventListener("click", (event) => {
      const trigger = event.target.closest(".ss-trigger");
      if (trigger) {
        event.preventDefault();
        openSearchSelect(trigger.closest("[data-ss]"));
        return;
      }
      const option = event.target.closest(".ss-option");
      if (option) {
        event.preventDefault();
        selectSearchOption(option.closest("[data-ss]"), option);
        return;
      }
      if (!event.target.closest("[data-ss]")) closeSearchSelects(dialog);
      if (event.target.closest("[data-ed-close]")) {
        close();
        return;
      }
      const tab = event.target.closest("[data-ed-tab]");
      if (tab) {
        state.tab = tab.dataset.edTab;
        state.photoFile = null;
        state.removePhoto = false;
        render();
        return;
      }
      const action = event.target.closest("[data-ed-action]");
      if (!action) return;
      handleAction(action);
    });

    dialog.addEventListener("input", (event) => {
      const target = event.target;
      if (target.matches(".ss-search")) {
        filterSearchOptions(target);
        return;
      }
      if (target.matches('[data-ed-action="member-search"]')) {
        state.memberQuery = target.value || "";
        filterMemberRows();
      }
    });

    dialog.addEventListener("keydown", (event) => {
      const search = event.target.closest(".ss-search");
      if (!search) return;
      const el = search.closest("[data-ss]");
      if (!el) return;
      const options = $$(".ss-option", el).filter((option) => !option.hidden);
      if (event.key === "Escape") {
        event.preventDefault();
        closeSearchSelects(dialog);
        return;
      }
      if (event.key === "Enter") {
        event.preventDefault();
        options[0]?.click();
        return;
      }
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        const current = document.activeElement;
        let index = options.indexOf(current);
        if (index < 0) index = -1;
        index += event.key === "ArrowDown" ? 1 : -1;
        index = Math.max(0, Math.min(options.length - 1, index));
        options[index]?.focus();
      }
    });

    dialog.addEventListener("change", (event) => {
      const target = event.target;
      if (target.matches('[data-ed-action="switch-cohort"]')) {
        API.setCohort(target.value, { silent: true });
        resetEditing();
        state.newCohort = false;
        render();
      }
      if (target.matches('[data-ed-action="bulk-assign"]')) {
        const item = state.bulk.find((entry) => entry.id === target.dataset.id);
        if (item) {
          item.memberId = target.value;
          renderBulkList();
        }
      }
      if (target.matches('[data-ed-action="bulk-files"]')) {
        handleBulkFiles(target.files);
      }
      if (target.matches('[data-ed-action="import-file"]')) {
        handleImport(target.files?.[0]);
      }
      if (target.matches('[data-ed-action="photo-file"]')) {
        state.photoFile = target.files?.[0] || null;
        state.removePhoto = false;
        renderMemberPhotoPreview();
      }
      if (target.matches('[data-ed-action="remove-photo"]')) {
        state.removePhoto = target.checked;
        if (target.checked) state.photoFile = null;
        renderMemberPhotoPreview();
      }
    });

    dialog.addEventListener("input", (event) => {
      const target = event.target;
      if (target.matches('[data-ed-action="member-search"]')) {
        state.memberQuery = target.value || "";
        filterMemberRows();
      }
    });

    dialog.addEventListener("submit", (event) => {
      const form = event.target;
      if (!form.matches("[data-ed-form]")) return;
      event.preventDefault();
      if (form.dataset.edForm === "cohort") submitCohort(form);
      if (form.dataset.edForm === "leadership") submitLeadership(form);
      if (form.dataset.edForm === "division") submitDivision(form);
      if (form.dataset.edForm === "member") submitMember(form);
    });

    dialog.addEventListener("close", () => {
      state.open = false;
      cleanupBulkUrls();
      state.photoFile = null;
      state.removePhoto = false;
    });

    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) close();
    });
  }

  function resetEditing() {
    state.editingDivisionId = null;
    state.newDivision = false;
    state.editingMemberId = null;
    state.newMember = false;
    state.photoFile = null;
    state.removePhoto = false;
    state.memberQuery = "";
    cleanupBulkUrls();
    state.bulk = [];
  }

  function open(options = {}) {
    if (!API.canEdit()) {
      API.toast("Mode kelola hanya untuk owner, admin, atau maintainer.");
      return;
    }
    ensureDialog();
    syncButton();
    state.open = true;
    if (options && options.tab) state.tab = options.tab;
    if (options && options.newCohort) {
      state.tab = "cohort";
      state.newCohort = true;
    }
    if (typeof dialog.showModal === "function" && !dialog.open) dialog.showModal();
    else if (!dialog.open) dialog.setAttribute("open", "");
    setStatus("Memuat data angkatan…", "busy");
    API.ensureReady()
      .then(() => {
        if (currentCohort() && !API.data.cohorts.some((cohort) => cohort.id === API.state.cohortId)) {
          API.setCohort(API.data.cohorts[0].id, { silent: true });
        }
        render();
        setStatus("Perubahan disimpan ke Supabase.", "");
      })
      .catch((error) => {
        render();
        setStatus(statusForError(error), "error");
      });
  }

  function openMember(memberId) {
    if (!API.canEdit()) {
      API.toast("Mode edit hanya untuk owner, admin, atau maintainer.");
      return;
    }
    ensureDialog();
    state.open = true;
    state.tab = "members";
    state.newMember = false;
    state.editingMemberId = memberId;
    state.editingDivisionId = null;
    state.newDivision = false;
    state.photoFile = null;
    state.removePhoto = false;
    if (typeof dialog.showModal === "function" && !dialog.open) dialog.showModal();
    else if (!dialog.open) dialog.setAttribute("open", "");
    setStatus("Memuat profil anggota…", "busy");
    API.ensureReady()
      .then(() => {
        render();
        setStatus("Perubahan disimpan ke Supabase.", "");
        const form = document.querySelector('[data-ed-form="member"]');
        form?.querySelector('[name="name"]')?.focus();
      })
      .catch((error) => {
        render();
        setStatus(statusForError(error), "error");
      });
  }

  function close() {
    if (!dialog) return;
    cleanupBulkUrls();
    if (typeof dialog.close === "function") dialog.close();
    else dialog.removeAttribute("open");
    state.open = false;
  }

  function syncButton() {
    const button = document.getElementById("manageAngkatanBtn");
    if (!button) return;
    button.hidden = !API.canEdit();
    button.onclick = open;
  }

  function render() {
    if (!dialog) return;
    const cohort = currentCohort();
    if (titleEl) titleEl.textContent = state.newCohort ? "Angkatan baru" : cohort ? cohortDateLabel(cohort) : "Angkatan";
    if (subtitleEl) {
      subtitleEl.textContent = state.newCohort
        ? "Isi identitas angkatan, lalu tambahkan divisi dan anggota."
        : cohort
          ? `${cohort.members.length} anggota · ${cohort.divisions.length} divisi · semua field bisa diubah.`
          : "Belum ada data angkatan.";
    }
    $$("[data-ed-tab]", dialog).forEach((button) => {
      const selected = button.dataset.edTab === state.tab;
      button.setAttribute("aria-selected", String(selected));
    });
    if (!cohort && !state.newCohort) {
      body.innerHTML = '<div class="ed-empty">Belum ada data angkatan. Tambahkan angkatan baru untuk mulai.</div>';
      return;
    }
    if (state.tab === "cohort") renderCohortTab();
    if (state.tab === "divisions") renderDivisionsTab();
    if (state.tab === "members") renderMembersTab();
    if (state.tab === "photos") renderPhotosTab();
    if (state.tab === "data") renderDataTab();
    initSearchSelects(body);
  }

  /* ----------------------------------------------------------------------
     Actions
     ---------------------------------------------------------------------- */

  async function handleAction(action) {
    const name = action.dataset.edAction;
    if (name === "switch-cohort") return;
    if (name === "save") {
      await saveNow();
      return;
    }
    if (name === "new-cohort") {
      state.newCohort = true;
      state.tab = "cohort";
      resetEditing();
      render();
      return;
    }
    if (name === "cancel-new-cohort") {
      state.newCohort = false;
      render();
      return;
    }
    if (name === "delete-cohort") {
      await deleteCohort();
      return;
    }
    if (name === "new-division") {
      state.newDivision = true;
      state.editingDivisionId = null;
      renderDivisionsTab();
      return;
    }
    if (name === "cancel-division") {
      state.newDivision = false;
      state.editingDivisionId = null;
      renderDivisionsTab();
      return;
    }
    if (name === "edit-division") {
      state.editingDivisionId = action.dataset.id;
      state.newDivision = false;
      renderDivisionsTab();
      return;
    }
    if (name === "delete-division") {
      await deleteDivision(action.dataset.id);
      return;
    }
    if (name === "new-member") {
      state.newMember = true;
      state.editingMemberId = null;
      state.photoFile = null;
      state.removePhoto = false;
      renderMembersTab();
      return;
    }
    if (name === "cancel-member") {
      state.newMember = false;
      state.editingMemberId = null;
      state.photoFile = null;
      state.removePhoto = false;
      renderMembersTab();
      return;
    }
    if (name === "edit-member") {
      state.editingMemberId = action.dataset.id;
      state.newMember = false;
      state.photoFile = null;
      state.removePhoto = false;
      renderMembersTab();
      return;
    }
    if (name === "delete-member") {
      await deleteMember(action.dataset.id);
      return;
    }
    if (name === "bulk-upload") {
      await uploadBulk();
      return;
    }
    if (name === "bulk-clear") {
      cleanupBulkUrls();
      state.bulk = [];
      renderPhotosTab();
      return;
    }
    if (name === "reload") {
      setStatus("Memuat ulang data…", "busy");
      try {
        await API.loadState({ force: true, render: true });
        resetEditing();
        render();
        setStatus("Data dimuat ulang dari Supabase.", "ok");
      } catch (error) {
        setStatus(statusForError(error), "error");
      }
      return;
    }
    if (name === "seed") {
      await saveNow("Data angkatan tersimpan ke Supabase.");
      return;
    }
    if (name === "export") {
      exportJson();
      return;
    }
    if (name === "import") {
      const input = $('[data-ed-action="import-file"]', dialog);
      input?.click();
      return;
    }
  }

  async function saveNow(message) {
    if (state.busy) return;
    state.busy = true;
    setStatus("Menyimpan ke Supabase…", "busy");
    try {
      await API.saveState();
      setStatus(message || "Tersimpan ke Supabase.", "ok");
      API.refreshAll();
    } catch (error) {
      setStatus(statusForError(error), "error");
    } finally {
      state.busy = false;
    }
  }

  /* ----------------------------------------------------------------------
     Cohort tab
     ---------------------------------------------------------------------- */

  function renderCohortTab() {
    const cohort = currentCohort();
    const editing = state.newCohort ? nextCohortDraft() : cohort;
    if (!editing) {
      body.innerHTML = '<div class="ed-empty">Belum ada angkatan.</div>';
      return;
    }
    const ketuaId = editing.leadership?.ketuaId || "";
    const wakilIds = new Set(editing.leadership?.wakilIds || []);
    const hasMembers = editing.members && editing.members.length > 0;
    body.innerHTML = `<div class="ed-switch-cohort">
      <label>Pilih angkatan</label>
      ${searchSelect({
        name: "cohortSwitch",
        value: editing.id,
        options: cohortOptionList(),
        placeholder: "Cari angkatan…",
        action: "switch-cohort",
        ariaLabel: "Pilih angkatan",
      })}
      <button class="ed-btn gold" type="button" data-ed-action="new-cohort">＋ Angkatan baru</button>
    </div>
    ${
      state.newCohort
        ? '<div class="ed-note info">Angkatan baru akan dibuat dengan ID internal sendiri. Setelah dibuat, tambahkan divisi dan anggota dari tab berikutnya.</div>'
        : ""
    }
    <div class="ed-cohort-meta">
      <span>ID ${esc(editing.id)}</span>
      <span class="${editing.available ? "ok" : ""}">${editing.available ? "Tampil di arsip" : "Belum tampil"}</span>
      <span>${editing.members?.length || 0} anggota</span>
      <span>${editing.divisions?.length || 0} divisi</span>
      <span>Media ${esc(editing.media?.prefix || editing.id)}</span>
    </div>
    <form class="ed-form" data-ed-form="cohort">
      <div class="ed-field"><label for="edYear">Tahun</label><input id="edYear" name="year" type="number" min="2000" max="2100" value="${esc(editing.year || "")}" required></div>
      <div class="ed-field"><label for="edBatch">Batch</label><input id="edBatch" name="batch" type="number" min="1" max="99" value="${esc(editing.batch || "")}" required></div>
      <div class="ed-field"><label for="edName">Nama angkatan</label><input id="edName" name="name" type="text" value="${esc(editing.name || "")}" required></div>
      <div class="ed-field"><label for="edTitle">Judul / identitas</label><input id="edTitleInput" name="title" type="text" value="${esc(editing.title || "")}" placeholder="JET Roadster Batch 2"></div>
      <div class="ed-field"><label for="edPeriod">Periode</label><input id="edPeriod" name="period" type="text" value="${esc(editing.period || "")}" placeholder="2026 – 2027"></div>
      <div class="ed-field"><label>Status</label>${searchSelect({
        name: "status",
        value: editing.status,
        options: [
          { value: "active", label: "Aktif" },
          { value: "archived", label: "Alumni" },
          { value: "planned", label: "Persiapan" },
        ],
        placeholder: "Status angkatan",
        ariaLabel: "Status angkatan",
      })}</div>
      <div class="ed-field"><label for="edStatusLabel">Label status</label><input id="edStatusLabel" name="statusLabel" type="text" value="${esc(editing.statusLabel || "")}" placeholder="Aktif"></div>
      <div class="ed-field"><label for="edSource">Sumber (opsional)</label><input id="edSource" name="sourceLabel" type="text" value="${esc(editing.sourceLabel || "")}" placeholder="Buku Angkatan ..."></div>
      <div class="ed-field is-wide"><label for="edDescription">Deskripsi angkatan</label><textarea id="edDescription" name="description" rows="3">${esc(editing.description || "")}</textarea></div>
      <div class="ed-field is-wide"><label for="edNotes">Catatan sumber (satu per baris)</label><textarea id="edNotes" name="notes" rows="3">${esc((editing.notes || []).join("\n"))}</textarea></div>
      <div class="ed-field"><label>Status tampil</label><label class="ed-check"><input type="checkbox" name="available"${editing.available ? " checked" : ""}> Tampilkan angkatan ini di arsip</label><small>Angkatan tanpa anggota tetap bisa disimpan, tetapi peta akan kosong.</small></div>
      <div class="ed-field"><label>Media bucket</label><input type="text" name="mediaBucket" value="${esc(editing.media?.bucket || "jetro-angkatan")}" readonly><small>Foto tidak masuk GitHub; bucket privat Supabase.</small></div>
      <div class="ed-form-actions">
        <button class="ed-btn primary" type="submit">${state.newCohort ? "Buat angkatan" : "Simpan angkatan"}</button>
        ${state.newCohort ? '<button class="ed-btn" type="button" data-ed-action="cancel-new-cohort">Batal</button>' : '<button class="ed-btn danger" type="button" data-ed-action="delete-cohort">Hapus angkatan</button>'}
      </div>
    </form>
    <form id="edLeadershipForm" class="ed-section" data-ed-form="leadership">
      <div class="ed-section-head"><div><h3>Pimpinan inti</h3><p>Ketua dan wakil diambil dari anggota angkatan ini. Posisi koordinator divisi diatur di tab Divisi.</p></div></div>
      <div class="ed-leadership">
        <div class="ed-field"><label>Ketua Angkatan</label>${searchSelect({
          name: "ketuaId",
          value: ketuaId,
          options: memberOptionList(),
          placeholder: "— belum ditetapkan —",
          emptyLabel: "— belum ditetapkan —",
          ariaLabel: "Cari ketua angkatan",
        })}<small>Ketik nama untuk mencari.</small></div>
        <div class="ed-field"><label>Wakil Ketua</label>${searchSelect({
          name: "wakilIds",
          value: Array.from(wakilIds),
          options: memberOptionList(),
          placeholder: "Cari wakil…",
          multiple: true,
          ariaLabel: "Cari wakil ketua",
        })}<small>Bisa lebih dari satu. Ketua otomatis dikeluarkan dari daftar wakil saat disimpan.</small></div>
      </div>
      <input type="hidden" name="cohortId" value="${esc(editing.id)}">
      <div class="ed-form-actions"><button class="ed-btn" type="submit"${hasMembers ? "" : " disabled"}>Simpan pimpinan</button></div>
    </form>
    <p class="ed-source">Semua perubahan disimpan ke tabel Supabase. Data awal berasal dari Buku Angkatan Batch 2; foto tetap di Storage.</p>`;
    initSearchSelects(body);
  }

  function submitCohort(form) {
    const data = new FormData(form);
    const year = Number(data.get("year")) || new Date().getFullYear();
    const batch = Number(data.get("batch")) || 1;
    const values = {
      year,
      batch,
      name: String(data.get("name") || "").trim(),
      title: String(data.get("title") || "").trim(),
      period: String(data.get("period") || "").trim(),
      status: String(data.get("status") || "planned"),
      statusLabel: String(data.get("statusLabel") || "").trim(),
      available: data.get("available") === "on",
      description: String(data.get("description") || "").trim(),
      sourceLabel: String(data.get("sourceLabel") || "").trim(),
      notes: lines(data.get("notes")),
    };
    if (!values.name) {
      setStatus("Nama angkatan wajib diisi.", "error");
      return;
    }
    if (state.newCohort) {
      const cohort = nextCohortDraft();
      Object.assign(cohort, values);
      cohort.id = API.uniqueId(`${year}-b${batch}`, new Set(API.data.cohorts.map((item) => item.id)));
      cohort.media = { bucket: "jetro-angkatan", prefix: cohort.id };
      cohort.leadership = { ketuaId: null, wakilIds: [] };
      API.commit(() => {
        API.data.cohorts.push(cohort);
      })
        .then(() => {
          state.newCohort = false;
          API.setCohort(cohort.id, { silent: true });
          resetEditing();
          setStatus(`Angkatan ${cohort.name} dibuat. Tambahkan divisi dan anggota.`, "ok");
          render();
        })
        .catch((error) => setStatus(statusForError(error), "error"));
      return;
    }
    const cohort = currentCohort();
    if (!cohort) return;
    API.commit(() => {
      Object.assign(cohort, values);
      cohort.media = cohort.media || { bucket: "jetro-angkatan", prefix: cohort.id };
    })
      .then(() => {
        setStatus("Angkatan tersimpan.", "ok");
        render();
      })
      .catch((error) => setStatus(statusForError(error), "error"));
  }

  function submitLeadership(form) {
    const cohort = currentCohort();
    if (!cohort) return;
    const data = new FormData(form);
    const ketuaId = String(data.get("ketuaId") || "");
    const wakilIds = data.getAll("wakilIds").map(String).filter((id) => id && id !== ketuaId);
    API.commit(() => {
      cohort.leadership = { ketuaId: ketuaId || null, wakilIds };
    })
      .then(() => {
        setStatus("Pimpinan tersimpan.", "ok");
        render();
      })
      .catch((error) => setStatus(statusForError(error), "error"));
  }

  async function deleteCohort() {
    const cohort = currentCohort();
    if (!cohort) return;
    if (API.data.cohorts.length <= 1) {
      setStatus("Minimal satu angkatan harus tetap ada.", "error");
      return;
    }
    if (!window.confirm(`Hapus ${cohort.name} ${cohort.year}? Foto tetap tersimpan di Supabase Storage.`)) return;
    try {
      await API.commit(() => {
        API.data.cohorts = API.data.cohorts.filter((item) => item.id !== cohort.id);
      }, { save: true });
      const next = API.data.cohorts.find((item) => item.available) || API.data.cohorts[0];
      API.setCohort(next.id, { silent: true });
      resetEditing();
      setStatus("Angkatan dihapus.", "ok");
      render();
    } catch (error) {
      setStatus(statusForError(error), "error");
    }
  }

  /* ----------------------------------------------------------------------
     Divisions tab
     ---------------------------------------------------------------------- */

  function renderDivisionsTab() {
    const cohort = currentCohort();
    if (!cohort) return;
    const editing = state.newDivision
      ? { id: "", name: "", color: nextDivisionColor(), description: "", responsibilities: [], leadId: "", leadTitle: "Koordinator Divisi", memberIds: [] }
      : state.editingDivisionId
        ? findDivision(state.editingDivisionId)
        : null;
    const form = editing
      ? `<form class="ed-form" data-ed-form="division">
          <input type="hidden" name="divisionId" value="${esc(editing.id)}">
          <div class="ed-field"><label>Nama divisi</label><input name="name" type="text" value="${esc(editing.name)}" required></div>
          <div class="ed-field"><label>Warna</label><input name="color" type="color" value="${safeColor(editing.color)}"></div>
          <div class="ed-field"><label>Koordinator</label>${searchSelect({
            name: "leadId",
            value: editing.leadId || "",
            options: cohort.members
              .filter((member) => member.divisionId === editing.id)
              .map((member) => ({
                value: member.id,
                label: member.name,
                meta: member.idJetro || "",
              })),
            placeholder: "— belum ditetapkan —",
            emptyLabel: "— belum ditetapkan —",
            ariaLabel: "Cari koordinator divisi",
          })}<small>Hanya anggota divisi ini yang bisa dipilih.</small></div>
          <div class="ed-field"><label>Label koordinator</label><input name="leadTitle" type="text" value="${esc(editing.leadTitle || "Koordinator Divisi")}"></div>
          <div class="ed-field is-wide"><label>Deskripsi divisi</label><textarea name="description" rows="2">${esc(editing.description || "")}</textarea></div>
          <div class="ed-field is-wide"><label>Tanggung jawab (satu per baris)</label><textarea name="responsibilities" rows="3">${esc((editing.responsibilities || []).join("\n"))}</textarea></div>
          <div class="ed-form-actions"><button class="ed-btn primary" type="submit">${state.newDivision ? "Tambah divisi" : "Simpan divisi"}</button><button class="ed-btn" type="button" data-ed-action="cancel-division">Batal</button></div>
        </form>`
      : `<div class="ed-toolbar"><button class="ed-btn gold" type="button" data-ed-action="new-division">＋ Tambah divisi</button><span class="ed-spacer"></span><span class="ed-pill">${cohort.divisions.length} divisi</span></div>`;

    const rows = cohort.divisions
      .map((division) => {
        const lead = division.leadId ? findMember(division.leadId) : null;
        return `<div class="ed-row" style="--accent:${safeColor(division.color)}">
          <span class="ed-dot" aria-hidden="true"></span>
          <span class="ed-row-copy"><b>${esc(division.name)}</b><small>${division.memberIds.length} anggota · ${
            lead ? esc(memberName(lead)) : "koordinator belum tercatat"
          }</small></span>
          <span class="ed-pill">${division.memberIds.length}</span>
          <span class="ed-row-actions"><button class="ed-btn small" type="button" data-ed-action="edit-division" data-id="${esc(
            division.id
          )}">Edit</button><button class="ed-btn small danger" type="button" data-ed-action="delete-division" data-id="${esc(
            division.id
          )}">Hapus</button></span>
        </div>`;
      })
      .join("");

    body.innerHTML = `${form}<div class="ed-section"><div class="ed-section-head"><div><h3>Divisi di ${esc(
      cohort.name
    )}</h3><p>Jumlah divisi tidak dibatasi. Anggota mengikuti divisi yang dipilih di tab Anggota.</p></div></div>${
      rows || '<div class="ed-empty">Belum ada divisi. Tambahkan divisi pertama.</div>'
    }</div>`;
    initSearchSelects(body);
  }

  function submitDivision(form) {
    const cohort = currentCohort();
    if (!cohort) return;
    const data = new FormData(form);
    const name = String(data.get("name") || "").trim();
    if (!name) {
      setStatus("Nama divisi wajib diisi.", "error");
      return;
    }
    const values = {
      name,
      color: String(data.get("color") || nextDivisionColor()),
      description: String(data.get("description") || "").trim(),
      responsibilities: lines(data.get("responsibilities")),
      leadId: String(data.get("leadId") || "") || null,
      leadTitle: String(data.get("leadTitle") || "").trim() || "Koordinator Divisi",
    };
    const divisionId = String(data.get("divisionId") || "");
    API.commit(() => {
      if (state.newDivision || !divisionId) {
        const id = API.uniqueId(name, new Set(cohort.divisions.map((division) => division.id)));
        cohort.divisions.push({ id, memberIds: [], ...values });
      } else {
        const division = findDivision(divisionId);
        if (division) Object.assign(division, values);
      }
      cohort.available = true;
    })
      .then(() => {
        state.newDivision = false;
        state.editingDivisionId = null;
        setStatus("Divisi tersimpan.", "ok");
        render();
      })
      .catch((error) => setStatus(statusForError(error), "error"));
  }

  async function deleteDivision(id) {
    const cohort = currentCohort();
    const division = findDivision(id);
    if (!cohort || !division) return;
    if (division.memberIds.length) {
      setStatus("Divisi masih punya anggota. Pindahkan anggota dulu sebelum menghapus.", "error");
      return;
    }
    if (!window.confirm(`Hapus divisi ${division.name}?`)) return;
    try {
      await API.commit(() => {
        cohort.divisions = cohort.divisions.filter((item) => item.id !== id);
      });
      resetEditing();
      setStatus("Divisi dihapus.", "ok");
      render();
    } catch (error) {
      setStatus(statusForError(error), "error");
    }
  }

  /* ----------------------------------------------------------------------
     Members tab
     ---------------------------------------------------------------------- */

  function renderMembersTab() {
    const cohort = currentCohort();
    if (!cohort) return;
    const editing = state.newMember
      ? {
          id: "",
          name: "",
          idJetro: "",
          divisionId: cohort.divisions[0]?.id || "",
          hobby: "",
          funFact: "",
          instagram: "",
          photoPath: "",
          thumbPath: "",
          photoUrl: "",
          thumbUrl: "",
          positions: [],
          sourcePage: "",
          sourceSlide: "",
        }
      : state.editingMemberId
        ? findMember(state.editingMemberId)
        : null;
    const form = editing
      ? renderMemberForm(editing)
      : `<div class="ed-toolbar"><button class="ed-btn gold" type="button" data-ed-action="new-member">＋ Tambah anggota</button><span class="ed-spacer"></span><span class="ed-pill">${cohort.members.length} anggota</span></div>`;

    const rows = cohort.members
      .slice()
      .sort((a, b) => (a.name || "").localeCompare(b.name || "", "id"))
      .map((member) => {
        const division = member.divisionId ? findDivision(member.divisionId) : null;
        return `<div class="ed-row" data-member-row data-search-text="${esc(
          `${member.name} ${member.idJetro || ""} ${division?.name || ""}`.toLowerCase()
        )}">
          <span class="ed-row-avatar">${member.thumbUrl || member.photoUrl ? `<img src="${esc(
            member.thumbUrl || member.photoUrl
          )}" alt="" loading="lazy">` : `<span class="photo-fallback">${esc(
            (member.name || "?").slice(0, 2).toUpperCase()
          )}</span>`}</span>
          <span class="ed-row-copy"><b>${esc(member.name)}</b><small>${esc(
            member.idJetro || "tanpa ID"
          )} · ${esc(division ? division.name : "tanpa divisi")} · ${esc(member.hobby || "hobi belum diisi")}</small></span>
          <span class="ed-row-actions"><button class="ed-btn small" type="button" data-ed-action="edit-member" data-id="${esc(
            member.id
          )}">Edit</button><button class="ed-btn small danger" type="button" data-ed-action="delete-member" data-id="${esc(
            member.id
          )}">Hapus</button></span>
        </div>`;
      })
      .join("");

    body.innerHTML = `${form}<div class="ed-section"><div class="ed-section-head"><div><h3>Anggota ${esc(
      cohort.name
    )}</h3><p>Semua field profil bisa diedit. Foto diunggah ke Supabase Storage.</p></div><label class="search-box" style="min-width:220px"><span aria-hidden="true">⌕</span><input type="search" data-ed-action="member-search" placeholder="Cari anggota..." value="${esc(
      state.memberQuery
    )}"></label></div><div class="ed-list" id="edMemberList">${
      rows || '<div class="ed-empty">Belum ada anggota.</div>'
    }</div></div>`;
    filterMemberRows();
    initSearchSelects(body);
  }

  function renderMemberForm(member) {
    const cohort = currentCohort();
    const photo = state.photoFile
      ? `<span class="photo-fallback" style="font-size:9px">Baru</span>`
      : member.thumbUrl || member.photoUrl
        ? `<img src="${esc(member.thumbUrl || member.photoUrl)}" alt="" loading="lazy">`
        : `<span class="photo-fallback">${esc((member.name || "?").slice(0, 2).toUpperCase())}</span>`;
    return `<form class="ed-form" data-ed-form="member">
      <input type="hidden" name="memberId" value="${esc(member.id)}">
      <div class="ed-field"><label>Nama lengkap</label><input name="name" type="text" value="${esc(member.name || "")}" required></div>
      <div class="ed-field"><label>ID Jetro / Roadster</label><input name="idJetro" type="text" value="${esc(member.idJetro || "")}" placeholder="JET00327"></div>
      <div class="ed-field"><label>Divisi</label>${searchSelect({
        name: "divisionId",
        value: member.divisionId || "",
        options: divisionOptionList(),
        placeholder: cohort.divisions.length ? "— tanpa divisi —" : "— belum ada divisi —",
        emptyLabel: cohort.divisions.length ? "— tanpa divisi —" : "— belum ada divisi —",
        ariaLabel: "Cari divisi anggota",
      })}</div>
      <div class="ed-field"><label>Instagram</label><input name="instagram" type="text" value="${esc(member.instagram || "")}" placeholder="username tanpa @"></div>
      <div class="ed-field"><label>Hobi</label><input name="hobby" type="text" value="${esc(member.hobby || "")}" placeholder="Hobi dari sumber"></div>
      <div class="ed-field is-wide"><label>Fun fact</label><textarea name="funFact" rows="2">${esc(member.funFact || "")}</textarea></div>
      <div class="ed-field is-wide"><label>Posisi tambahan (satu per baris)</label><textarea name="positions" rows="2" placeholder="Contoh: Sekretaris Angkatan">${esc(memberPositionsText(member))}</textarea><small>Ketua, wakil, dan koordinator divisi diatur di tab Angkatan/Divisi.</small></div>
      <div class="ed-field"><label>Halaman sumber</label><input name="sourcePage" type="number" min="0" value="${esc(member.sourcePage || "")}"></div>
      <div class="ed-field"><label>Slide sumber</label><input name="sourceSlide" type="number" min="0" value="${esc(member.sourceSlide || "")}"></div>
      <div class="ed-field is-wide"><label>Foto profil</label><div class="ed-photo-current"><span class="ed-photo-preview" id="edPhotoPreview">${photo}</span><span><input class="ed-photo-input" type="file" name="photo" accept="image/*" data-ed-action="photo-file"><small>JPG/PNG/WebP, maks 5 MB. Thumbnail dibuat otomatis.</small></span></div>${member.photoPath ? `<label class="ed-check" style="margin-top:6px"><input type="checkbox" name="removePhoto" data-ed-action="remove-photo"${state.removePhoto ? " checked" : ""}> Hapus foto saat menyimpan</label>` : ""}</div>
      <div class="ed-form-actions"><button class="ed-btn primary" type="submit">${state.newMember ? "Tambah anggota" : "Simpan anggota"}</button><button class="ed-btn" type="button" data-ed-action="cancel-member">Batal</button></div>
    </form>`;
  }

  function renderMemberPhotoPreview() {
    const preview = document.getElementById("edPhotoPreview");
    if (!preview) return;
    if (state.photoFile) {
      const url = URL.createObjectURL(state.photoFile);
      preview.innerHTML = `<img src="${url}" alt="">`;
      return;
    }
    const member = state.newMember ? null : findMember(state.editingMemberId);
    if (member && (member.thumbUrl || member.photoUrl) && !state.removePhoto) {
      preview.innerHTML = `<img src="${esc(member.thumbUrl || member.photoUrl)}" alt="">`;
    } else {
      preview.innerHTML = `<span class="photo-fallback">${esc(
        (member?.name || "?").slice(0, 2).toUpperCase()
      )}</span>`;
    }
  }

  async function submitMember(form) {
    const cohort = currentCohort();
    if (!cohort) return;
    const data = new FormData(form);
    const memberId = String(data.get("memberId") || "");
    const existing = memberId ? findMember(memberId) : null;
    const name = String(data.get("name") || "").trim();
    if (!name) {
      setStatus("Nama anggota wajib diisi.", "error");
      return;
    }
    const values = {
      name,
      displayName: name,
      idJetro: String(data.get("idJetro") || "").trim(),
      divisionId: String(data.get("divisionId") || ""),
      hobby: String(data.get("hobby") || "").trim(),
      funFact: String(data.get("funFact") || "").trim(),
      instagram: String(data.get("instagram") || "").trim().replace(/^@+/, ""),
      positions: parsePositions(data.get("positions")),
      sourcePage: Number(data.get("sourcePage")) || null,
      sourceSlide: Number(data.get("sourceSlide")) || null,
    };
    if (state.busy) return;
    state.busy = true;
    setStatus("Menyimpan anggota…", "busy");
    try {
      let member = existing;
      if (!member) {
        const id = API.uniqueId(name, new Set(cohort.members.map((item) => item.id)));
        member = {
          id,
          photoPath: "",
          thumbPath: "",
          photoUrl: "",
          thumbUrl: "",
        };
      }
      const photoFile = state.photoFile;
      const removePhoto = state.removePhoto;
      if (photoFile) {
        await API.uploadMemberPhoto(cohort, member, photoFile);
      } else if (removePhoto && member.photoPath) {
        await API.deleteMemberPhoto(cohort, member);
      }
      await API.commit(() => {
        Object.assign(member, values);
        if (!existing) cohort.members.push(member);
        cohort.available = true;
      });
      state.newMember = false;
      state.editingMemberId = null;
      state.photoFile = null;
      state.removePhoto = false;
      setStatus(photoFile ? "Anggota dan foto tersimpan." : "Anggota tersimpan.", "ok");
      render();
      API.setCohort(cohort.id, { silent: true });
    } catch (error) {
      setStatus(statusForError(error), "error");
    } finally {
      state.busy = false;
    }
  }

  async function deleteMember(id) {
    const cohort = currentCohort();
    const member = findMember(id);
    if (!cohort || !member) return;
    if (!window.confirm(`Hapus ${member.name} dari ${cohort.name}? Foto tetap tersimpan di Storage.`)) return;
    try {
      await API.commit(() => {
        cohort.members = cohort.members.filter((item) => item.id !== id);
        if (cohort.leadership?.ketuaId === id) cohort.leadership.ketuaId = null;
        if (Array.isArray(cohort.leadership?.wakilIds)) {
          cohort.leadership.wakilIds = cohort.leadership.wakilIds.filter((item) => item !== id);
        }
        cohort.divisions.forEach((division) => {
          if (division.leadId === id) division.leadId = null;
          division.memberIds = division.memberIds.filter((item) => item !== id);
        });
      });
      resetEditing();
      setStatus("Anggota dihapus.", "ok");
      render();
    } catch (error) {
      setStatus(statusForError(error), "error");
    }
  }

  function filterMemberRows() {
    const query = state.memberQuery.trim().toLowerCase();
    $$("[data-member-row]").forEach((row) => {
      row.hidden = Boolean(query && !row.dataset.searchText.includes(query));
    });
  }

  /* ----------------------------------------------------------------------
     Photos tab
     ---------------------------------------------------------------------- */

  function renderPhotosTab() {
    const cohort = currentCohort();
    if (!cohort) return;
    const withPhotos = cohort.members.filter((member) => member.photoPath && member.thumbPath).length;
    const missing = cohort.members.filter((member) => !member.photoPath || !member.thumbPath);
    const percent = cohort.members.length ? Math.round((withPhotos / cohort.members.length) * 100) : 0;
    const bulkRows = state.bulk
      .map((item, index) => {
        const member = item.memberId ? findMember(item.memberId) : null;
        const statusClass = item.status === "ok" ? "ok" : item.status === "error" ? "error" : "";
        return `<div class="ed-bulk-row">
          <span class="ed-bulk-thumb">${item.url ? `<img src="${item.url}" alt="">` : ""}</span>
          <span class="ed-bulk-file"><b>${esc(item.name)}</b><small>${Math.round(item.size / 1024)} KB · ${
            member ? `${esc(member.name)} · ${esc(findDivision(member.divisionId)?.name || "tanpa divisi")}` : "belum cocok"
          }</small></span>
          ${searchSelect({
            name: "bulkAssign",
            value: item.memberId || "",
            options: memberOptionList(),
            placeholder: "— pilih anggota —",
            emptyLabel: "— pilih anggota —",
            action: "bulk-assign",
            bulkId: item.id,
            ariaLabel: `Pilih anggota untuk ${item.name}`,
          })}
          <span class="ed-bulk-status ${statusClass}" data-bulk-status="${esc(item.id)}">${esc(
            item.status === "ok" ? "✓ terunggah" : item.status === "error" ? item.error || "gagal" : "siap"
          )}</span>
        </div>`;
      })
      .join("");

    body.innerHTML = `<div class="ed-note info">Bulk upload mencocokkan nama file dengan nama anggota. Contoh: <b>Rafi Kamil Arief.webp</b> atau <b>rafi-kamil-arief.jpg</b> akan cocok dengan Rafi Kamil Arief. File yang tidak cocok bisa dipilih manual di tabel.</div>
      <div class="ed-cohort-meta"><span>${withPhotos} / ${cohort.members.length} anggota punya foto</span><span class="${withPhotos === cohort.members.length ? "ok" : ""}">${percent}%</span><span>Bucket ${esc(cohort.media?.bucket || "jetro-angkatan")}</span></div>
      <div class="ed-progress"><i style="width:${percent}%"></i></div>
      <div class="ed-section">
        <div class="ed-section-head"><div><h3>Upload massal</h3><p>Pilih banyak foto sekaligus. Thumbnail WebP dibuat otomatis dan hanya blob-nya yang dikirim ke Supabase Storage.</p></div></div>
        <label class="ed-drop"><b>Pilih foto atau seret ke sini</b><small>JPG, PNG, atau WebP · maks 5 MB per file · nama file = nama anggota</small><input type="file" accept="image/*" multiple data-ed-action="bulk-files"></label>
        ${bulkRows ? `<div class="ed-bulk-list">${bulkRows}</div><div class="ed-toolbar" style="margin-top:10px"><button class="ed-btn gold" type="button" data-ed-action="bulk-upload"${state.bulkBusy ? " disabled" : ""}>Upload ${state.bulk.filter((item) => item.memberId).length} foto</button><button class="ed-btn" type="button" data-ed-action="bulk-clear"${state.bulkBusy ? " disabled" : ""}>Bersihkan</button><span class="ed-spacer"></span><span class="ed-pill">${state.bulk.filter((item) => !item.memberId).length} belum cocok</span></div>` : ""}
      </div>
      <div class="ed-section">
        <div class="ed-section-head"><div><h3>Foto yang sudah ada</h3><p>${withPhotos} anggota sudah punya foto. ${missing.length} belum.</p></div></div>
        ${
          missing.length
            ? `<div class="ed-photo-grid">${missing
                .map(
                  (member) =>
                    `<div class="ed-photo-card"><span class="photo-fallback">${esc(
                      (member.name).slice(0, 2).toUpperCase()
                    )}</span><span class="ed-photo-copy"><b>${esc(member.name)}</b><small>belum ada foto</small></span></div>`
                )
                .join("")}</div>`
            : '<div class="ed-empty">Semua anggota sudah punya foto.</div>'
        }
      </div>`;
    initSearchSelects(body);
  }

  function cleanupBulkUrls() {
    state.bulk.forEach((item) => {
      if (item.url) URL.revokeObjectURL(item.url);
    });
  }

  function handleBulkFiles(fileList) {
    const cohort = currentCohort();
    if (!cohort || !fileList) return;
    const existingNames = new Set(state.bulk.map((item) => item.name));
    const additions = Array.from(fileList)
      .filter((file) => !existingNames.has(file.name))
      .map((file) => {
        const member = API.findMemberByFilename(cohort, file.name);
        const sizeOk = file.size <= 5 * 1024 * 1024;
        return {
          id: `bulk-${bulkSeq++}`,
          file,
          name: file.name,
          size: file.size,
          memberId: member && sizeOk ? member.id : "",
          url: URL.createObjectURL(file),
          status: sizeOk ? "ready" : "error",
          error: sizeOk ? "" : "lebih dari 5 MB",
        };
      });
    state.bulk = [...state.bulk, ...additions];
    renderPhotosTab();
    setStatus(
      `${additions.length} file ditambahkan · ${state.bulk.length} total. Periksa pencocokan sebelum upload.`,
      ""
    );
  }

  async function uploadBulk() {
    const cohort = currentCohort();
    if (!cohort || state.bulkBusy) return;
    const items = state.bulk.filter((item) => item.memberId && item.status !== "ok");
    if (!items.length) {
      setStatus("Tidak ada foto yang cocok untuk diunggah.", "error");
      return;
    }
    state.bulkBusy = true;
    let done = 0;
    setStatus(`Mengunggah 0 / ${items.length} foto…`, "busy");
    for (const item of items) {
      const member = findMember(item.memberId);
      if (!member) {
        item.status = "error";
        item.error = "anggota hilang";
        updateBulkStatus(item);
        continue;
      }
      try {
        await API.uploadMemberPhoto(cohort, member, item.file);
        item.status = "ok";
        item.error = "";
        done += 1;
        updateBulkStatus(item);
        setStatus(`Mengunggah ${done} / ${items.length} foto…`, "busy");
      } catch (error) {
        item.status = "error";
        item.error = error.message || "gagal";
        updateBulkStatus(item);
      }
    }
    try {
      await API.saveState();
      API.refreshAll();
      setStatus(`${done} foto terunggah dan data tersimpan.`, done ? "ok" : "error");
    } catch (error) {
      setStatus(statusForError(error), "error");
    } finally {
      state.bulkBusy = false;
      renderPhotosTab();
    }
  }

  function updateBulkStatus(item) {
    const target = $(`[data-bulk-status="${item.id}"]`);
    if (!target) return;
    target.textContent = item.status === "ok" ? "✓ terunggah" : item.error || "gagal";
    target.className = `ed-bulk-status ${item.status === "ok" ? "ok" : "error"}`;
  }

  /* ----------------------------------------------------------------------
     Data tab
     ---------------------------------------------------------------------- */

  function renderDataTab() {
    const cohort = currentCohort();
    const payload = {
      schemaVersion: API.data.schemaVersion || 2,
      app: API.data.app || "Jetro Hub",
      generatedFrom: API.data.generatedFrom || null,
      sourceNotes: API.data.sourceNotes || [],
      cohorts: API.data.cohorts,
    };
    body.innerHTML = `<div class="ed-note">Semua data angkatan (termasuk foto path, divisi, dan peran) disimpan sebagai satu row JSON di <b>public.angkatan_state</b>. Foto tetap berupa object Storage, bukan blob di database.</div>
      <div class="ed-cohort-meta"><span>Sumber: ${esc(API.state.dataSource)}</span><span>Tersimpan: ${esc(
        formatTime(API.state.lastSavedAt || API.state.lastRemoteAt)
      )}</span><span>${API.data.cohorts.length} angkatan</span><span>${cohort?.members.length || 0} anggota</span></div>
      <div class="ed-data-actions">
        <button class="ed-btn primary" type="button" data-ed-action="save">Simpan ke Supabase</button>
        <button class="ed-btn" type="button" data-ed-action="reload">Muat ulang dari Supabase</button>
        <button class="ed-btn" type="button" data-ed-action="export">Ekspor JSON</button>
        <button class="ed-btn" type="button" data-ed-action="import">Impor JSON</button>
        <input type="file" accept="application/json,.json" data-ed-action="import-file" hidden>
      </div>
      <div class="ed-section"><div class="ed-section-head"><div><h3>Ekspor / impor</h3><p>File JSON tidak berisi blob foto; hanya path Supabase Storage. Gunakan untuk backup atau pindah angkatan.</p></div></div><textarea class="ed-json" readonly>${esc(
        JSON.stringify(payload, null, 2)
      ).slice(0, 12000)}</textarea></div>`;
  }

  function exportJson() {
    const payload = {
      schemaVersion: API.data.schemaVersion || 2,
      app: API.data.app || "Jetro Hub",
      generatedFrom: API.data.generatedFrom || null,
      sourceNotes: API.data.sourceNotes || [],
      cohorts: API.data.cohorts,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `jetro-angkatan-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    setStatus("Data diekspor sebagai JSON.", "ok");
  }

  function handleImport(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const parsed = JSON.parse(String(reader.result || "{}"));
        if (!parsed || !Array.isArray(parsed.cohorts) || !parsed.cohorts.length) {
          throw new Error("File JSON tidak memiliki array cohorts.");
        }
        if (!window.confirm("Impor data ini? Data angkatan di Supabase akan ditimpa.")) return;
        setStatus("Mengimpor data…", "busy");
        API.replaceData(parsed, { render: true });
        await API.saveState();
        resetEditing();
        setStatus("Data berhasil diimpor dan disimpan.", "ok");
        render();
      } catch (error) {
        setStatus(statusForError(error), "error");
      }
    };
    reader.readAsText(file);
  }

  /* ----------------------------------------------------------------------
     Boot
     ---------------------------------------------------------------------- */

  function init() {
    ensureDialog();
    syncButton();
    document.addEventListener("jh:unlocked", syncButton);
    document.addEventListener("jh:angkatan-data", () => {
      syncButton();
      if (state.open) {
        setStatus("Data angkatan diperbarui.", "");
        render();
      }
    });
    document.addEventListener("jh:angkatan-saved", (event) => {
      if (state.open) {
        setStatus(`Tersimpan ${formatTime(event.detail?.at || Date.now())}.`, "ok");
      }
    });
    document.addEventListener("jh:angkatan-ready", () => {
      syncButton();
      if (state.open) render();
    });
  }

  window.JetroAngkatanEditor = {
    open,
    openMember,
    close,
    render,
    get state() {
      return state;
    },
  };

  init();
})();
