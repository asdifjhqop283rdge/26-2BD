/* ============================================================
   외계인 연구소 (Extraterrestrial Research Lab) — script.js
   테마 전환 / 프로젝트 필터 / 상세 로그 모달 / 시계·신호 / 폼
   ============================================================ */
(function () {
  'use strict';

  /* ---------- 1. 테마 전환 (다크 관측 모드 <-> 라이트 모드) ---------- */
  var root = document.documentElement;
  var toggleBtn = document.getElementById('theme-toggle');
  var themeLabel = toggleBtn ? toggleBtn.querySelector('.theme-label') : null;
  var themeIcon = toggleBtn ? toggleBtn.querySelector('.theme-icon') : null;

  function applyTheme(theme) {
    root.setAttribute('data-theme', theme);
    var isLight = theme === 'light';
    if (toggleBtn) toggleBtn.setAttribute('aria-pressed', String(isLight));
    if (themeLabel) themeLabel.textContent = isLight ? '다크 관측 모드' : '라이트 모드';
    if (themeIcon) themeIcon.textContent = isLight ? '☾' : '☀';
  }

  applyTheme(root.getAttribute('data-theme') || 'dark');

  if (toggleBtn) {
    toggleBtn.addEventListener('click', function () {
      var next = root.getAttribute('data-theme') === 'light' ? 'dark' : 'light';
      applyTheme(next);
      try { localStorage.setItem('et-lab-theme', next); } catch (e) {}
    });
  }

  /* ---------- 2. 관측 시계 + 신호 강도 (KST) ---------- */
  var clockEl = document.getElementById('obs-clock');
  var signalEl = document.getElementById('signal-strength');

  function tickClock() {
    if (!clockEl) return;
    var now = new Date();
    var pad = function (n) { return String(n).padStart(2, '0'); };
    clockEl.textContent =
      pad(now.getHours()) + ':' + pad(now.getMinutes()) + ':' + pad(now.getSeconds());
  }
  tickClock();
  setInterval(tickClock, 1000);

  function tickSignal() {
    if (!signalEl) return;
    signalEl.textContent = (72 + Math.floor(Math.random() * 27)) + '%';
  }
  tickSignal();
  setInterval(tickSignal, 4000);

  /* ---------- 3. 통계 카운트업 ---------- */
  var counters = document.querySelectorAll('[data-count]');
  var animateCount = function (el) {
    var target = parseInt(el.getAttribute('data-count'), 10) || 0;
    var start = null;
    var step = function (ts) {
      if (!start) start = ts;
      var p = Math.min((ts - start) / 1200, 1);
      el.textContent = Math.round(target * p);
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  };
  if ('IntersectionObserver' in window && counters.length) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          animateCount(entry.target);
          io.unobserve(entry.target);
        }
      });
    }, { threshold: 0.4 });
    counters.forEach(function (el) { io.observe(el); });
  } else {
    counters.forEach(function (el) { el.textContent = el.getAttribute('data-count'); });
  }

  /* ---------- 4. 프로젝트 필터링 ---------- */
  var filterBtns = document.querySelectorAll('.filter-btn');
  var cards = Array.prototype.slice.call(document.querySelectorAll('.project-card'));
  var filterStatus = document.getElementById('filter-status');
  var emptyState = document.getElementById('empty-state');

  function applyFilter(category) {
    var visible = 0;
    cards.forEach(function (card) {
      var show = category === 'all' || card.getAttribute('data-category') === category;
      card.classList.toggle('is-hidden', !show);
      if (show) visible++;
    });
    if (filterStatus) {
      var label = { all: '전체', assignment: '과제', experiment: '실험', observation: '관측' }[category] || category;
      filterStatus.textContent = label + ' ' + visible + '건 표시 중 (전체 ' + cards.length + '건)';
    }
    if (emptyState) emptyState.hidden = visible !== 0;
  }

  filterBtns.forEach(function (btn) {
    btn.addEventListener('click', function () {
      filterBtns.forEach(function (b) { b.classList.remove('is-active'); });
      btn.classList.add('is-active');
      applyFilter(btn.getAttribute('data-filter'));
    });
  });

  /* ---------- 5. 상세 로그 모달 ---------- */
  var modal = document.getElementById('log-modal');
  var modalTitle = document.getElementById('modal-title');
  var modalMeta = document.getElementById('modal-meta');
  var modalDetail = document.getElementById('modal-detail');
  var modalClose = document.getElementById('modal-close');
  var modalOk = document.getElementById('modal-ok');
  var lastFocused = null;

  function openModal(card) {
    if (!modal) return;
    lastFocused = document.activeElement;
    modalTitle.textContent = card.getAttribute('data-title') || card.querySelector('h3').textContent;
    modalMeta.textContent = card.getAttribute('data-meta') || '';
    modalDetail.textContent = card.getAttribute('data-detail') || '';
    modal.hidden = false;
    document.body.style.overflow = 'hidden';
    if (modalClose) modalClose.focus();
  }

  function closeModal() {
    if (!modal) return;
    modal.hidden = true;
    document.body.style.overflow = '';
    if (lastFocused && lastFocused.focus) lastFocused.focus();
  }

  cards.forEach(function (card) {
    var btn = card.querySelector('.card-btn');
    if (btn) {
      btn.addEventListener('click', function (e) {
        e.stopPropagation();
        openModal(card);
      });
    }
    card.addEventListener('click', function () { openModal(card); });
    card.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openModal(card);
      }
    });
  });

  if (modalClose) modalClose.addEventListener('click', closeModal);
  if (modalOk) modalOk.addEventListener('click', closeModal);
  if (modal) {
    modal.addEventListener('click', function (e) {
      if (e.target === modal) closeModal(); /* 배경 클릭 시 닫기 */
    });
  }
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && modal && !modal.hidden) closeModal();
  });

  /* ---------- 6. 교신 폼 (백엔드 없는 데모 수신 처리) ---------- */
  var form = document.getElementById('contact-form');
  var formStatus = document.getElementById('form-status');

  if (form) {
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var name = form.elements.sender.value.trim();
      var email = form.elements.email.value.trim();
      var message = form.elements.message.value.trim();

      if (!name || !email || !message) {
        formStatus.textContent = '⚠ 모든 항목을 입력해 주세요. 신호가 불완전합니다.';
        formStatus.className = 'form-status error';
        return;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        formStatus.textContent = '⚠ 이메일 형식이 올바르지 않습니다. 교신 주소를 확인해 주세요.';
        formStatus.className = 'form-status error';
        return;
      }
      formStatus.textContent =
        '✔ 교신 수신 완료, ' + name + '님. Sector 7G 관측실이 신호를 기록했습니다. (데모 폼 — 실제 전송 없음)';
      formStatus.className = 'form-status ok';
      form.reset();
    });
  }

  /* ---------- 7. 부드러운 섹션 이동 보강 ---------- */
  /* CSS의 scroll-behavior:smooth가 기본이나, 구형 브라우저 대비 JS 폴백 제공 */
  var navLinks = document.querySelectorAll('.main-nav a, .hero-actions a, .logo');
  navLinks.forEach(function (link) {
    link.addEventListener('click', function (e) {
      var href = link.getAttribute('href');
      if (!href || href.charAt(0) !== '#') return;
      var target = document.querySelector(href);
      if (!target) return;
      e.preventDefault();
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      history.replaceState(null, '', href);
    });
  });
})();
