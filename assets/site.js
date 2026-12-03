(function () {
  // 1. Sticky Header Scroll Elevation
  const header = document.querySelector('.site-header');
  if (header) {
    const onScroll = () => header.classList.toggle('scrolled', window.scrollY > 12);
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
  }

  // 2. Mobile Drawer Toggle
  const menuBtn = document.querySelector('.menu-toggle');
  const drawer = document.getElementById('mobile-drawer');
  if (menuBtn && drawer) {
    menuBtn.addEventListener('click', () => {
      const open = drawer.classList.toggle('open');
      menuBtn.setAttribute('aria-expanded', String(open));
      document.body.style.overflow = open ? 'hidden' : '';
    });
    drawer.querySelectorAll('a').forEach((link) => {
      link.addEventListener('click', () => {
        drawer.classList.remove('open');
        menuBtn.setAttribute('aria-expanded', 'false');
        document.body.style.overflow = '';
      });
    });
  }

  // 3. Subtle Editorial Scroll Reveals
  const reveals = document.querySelectorAll('.reveal');
  if (reveals.length && 'IntersectionObserver' in window) {
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('in');
            io.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12, rootMargin: '0px 0px -30px 0px' }
    );
    reveals.forEach((el) => io.observe(el));
  } else {
    reveals.forEach((el) => el.classList.add('in'));
  }

  // 4. Interactive Currency Toggle (₦ NGN | $ USD)
  const currencyBtns = document.querySelectorAll('[data-currency]');
  const priceNodes = document.querySelectorAll('[data-ngn][data-usd]');
  if (currencyBtns.length && priceNodes.length) {
    const setCurrency = (code) => {
      currencyBtns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.currency === code)));
      priceNodes.forEach((el) => {
        el.textContent = code === 'USD' ? el.dataset.usd : el.dataset.ngn;
      });
    };
    currencyBtns.forEach((btn) => {
      btn.addEventListener('click', () => setCurrency(btn.dataset.currency));
    });
  }

  // 5. Interactive Pre-Arrival Comparison Sheet (Homepage Specimen)
  const sources = {
    invoice: {
      row: 'row-invoice',
      ref: 'MF20260051904 · Commercial Invoice Line 02',
      value: 'Cold-rolled steel coils · $196,000 FOB',
      desc: 'Declared HS 7209.25.00.00 (10% duty). AI flags thickness specification matches 7209.17.00.00 (5% duty) under ECOWAS CET.'
    },
    packing: {
      row: 'row-packing',
      ref: 'Packing List · Gross Weight Declaration',
      value: '81,200 kg gross · 42 coils',
      desc: 'Shipper packing schedule lists 81,200 kg gross weight across 42 strapped steel coils.'
    },
    bill: {
      row: 'row-bill',
      ref: 'MSCU77291038 · Ocean Bill of Lading',
      value: '84,600 kg carrier entry',
      desc: 'Carrier manifest exceeds the packing list by 3,400 kg (+4.19%). Must be amended before vessel ETA to prevent NCS query.'
    },
    permit: {
      row: 'row-permit',
      ref: 'Regulatory Check · Mill Certificate & SONCAP',
      value: 'MTC-4491 verified · PC pending',
      desc: 'Mill test certificate attached. Product Certificate reference should be linked to Form M before PAAR submission.'
    }
  };

  const docButtons = document.querySelectorAll('[data-source]');
  const sourceWindow = document.querySelector('.source-window');
  if (docButtons.length && sourceWindow) {
    docButtons.forEach((button) => {
      button.addEventListener('click', () => {
        docButtons.forEach((b) => b.setAttribute('aria-pressed', String(b === button)));
        const item = sources[button.dataset.source];
        if (!item) return;

        document.querySelectorAll('.paper .ledger > div').forEach((row) => {
          row.classList.toggle('active-row', row.id === item.row);
        });

        sourceWindow.style.opacity = '0.35';
        setTimeout(() => {
          const refEl = document.getElementById('source-ref');
          const valEl = document.getElementById('source-value');
          const descEl = document.getElementById('source-desc');
          if (refEl) refEl.textContent = item.ref;
          if (valEl) valEl.textContent = item.value;
          if (descEl) descEl.textContent = item.desc;
          sourceWindow.style.opacity = '1';
        }, 120);
      });
    });
  }
})();
