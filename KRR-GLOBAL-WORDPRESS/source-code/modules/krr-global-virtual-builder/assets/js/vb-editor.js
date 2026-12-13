(function () {
  var cfg = window.KrrVbConfig || { restBase: '/wp-json/krr-global-vb/v1/', nonce: '' };
  var state = { pages: [], currentPageId: 0, blocks: [], selectedIdx: -1, templates: [], starterTemplates: [], components: [], dragIdx: -1 };

  var statusEl = document.getElementById('krr-vb-status');
  var pageSelect = document.getElementById('krr-vb-page-select');
  var canvas = document.getElementById('krr-vb-canvas');
  var inspector = document.getElementById('krr-vb-section-inspector');

  var SHORTCODES = [
    'krr_school_directory',
    'krr_virtual_school',
    'krr_admissions_apply',
    'krr_school_register',
    'krr_receipt_verify',
    'krr_report_card_verify',
    'krr_portal_login',
    'krr_contact_form',
    'krr_pricing_plans',
    'krr_academics_guide',
    'krr_faq_list',
    'krr_developer_portal',
  ];

  function setStatus(msg, isErr) {
    statusEl.textContent = msg;
    statusEl.style.color = isErr ? '#b91c1c' : '#047857';
  }

  function api(path, opts) {
    opts = opts || {};
    var headers = Object.assign({ 'Content-Type': 'application/json', 'X-WP-Nonce': cfg.nonce }, opts.headers || {});
    return fetch(cfg.restBase + path, Object.assign({}, opts, { headers: headers })).then(function (r) {
      return r.json().then(function (data) {
        if (!r.ok) throw new Error(data.error || data.message || 'Request failed');
        return data;
      });
    });
  }

  function defaultBlock(type) {
    if (type === 'hero') {
      return {
        type: 'hero',
        heading: 'Clear Admissions, Honest Fee Records & Bilingual School Administration',
        body: 'Parents apply online, bursars verify MTN MoMo and Orange Money transfers before updating ledgers, and families download QR-verified A4 receipts.',
        buttonText: 'Open School Portal',
        buttonUrl: '/krr-portal/',
        imageUrl: '',
        padding: 48,
        columns: 1,
      };
    }
    if (type === 'columns') {
      return {
        type: 'columns',
        heading: 'Key Institutional Pillars',
        columns: 3,
        padding: 32,
        items: [
          { title: 'Anglophone Track', text: 'Nursery, Primary, Form 1 to Upper Sixth (GCE O/L & A/L)' },
          { title: 'Francophone Track', text: 'Maternelle, SIL–CM2, 6ème à Terminale A, C, D' },
          { title: 'Technical Trades', text: 'Workshop-weighted grading for practical vocational programs' },
        ],
      };
    }
    if (type === 'stats_strip') {
      return {
        type: 'stats_strip',
        heading: 'Built for Daily School Accountability',
        columns: 3,
        padding: 28,
        items: [
          { title: 'Multi-School Isolation', text: 'Each accredited school runs its own records, fees, and staff roster' },
          { title: 'Manual MoMo Controls', text: 'Bursars inspect transaction IDs and screenshots before confirming' },
          { title: 'Public QR Verification', text: 'Receipts (KRRV-...) and report cards (KRR-RC-...) verify online' },
        ],
      };
    }
    if (type === 'curriculum_pathways') {
      return {
        type: 'curriculum_pathways',
        heading: 'Supported Academic & Technical Pathways',
        columns: 3,
        padding: 32,
        items: [
          { title: 'Anglophone General (GCE)', text: 'Form 1–5 and Lower/Upper Sixth Science & Arts with continuous assessment and exam weighting.' },
          { title: 'Francophone General (OBC)', text: '6ème à Terminale Séries A, C, D with official weighted coefficients and bilingual report cards.' },
          { title: 'Technical & Vocational', text: 'Building Construction, Electrical Installation, Motor Mechanics, and Tailoring workshop evaluations.' },
        ],
      };
    }
    if (type === 'pricing_plans') {
      return {
        type: 'pricing_plans',
        heading: 'Transparent Institutional Plans',
        columns: 3,
        padding: 28,
        items: [],
      };
    }
    if (type === 'faq_accordion') {
      return {
        type: 'faq_accordion',
        heading: 'Frequently Asked Questions',
        padding: 28,
        items: [
          { title: 'Are Mobile Money payments confirmed automatically?', text: 'No. Every MTN MoMo or Orange Money submission stays pending until the school bursar verifies the transfer reference.' },
          { title: 'Does one installation support both English and French curricula?', text: 'Yes. Schools run Anglophone, Francophone, and Technical tracks inside a unified academic calendar.' },
        ],
      };
    }
    if (type === 'contact_form') {
      return {
        type: 'contact_form',
        heading: 'Reach KRR GLOBAL Onboarding & Support',
        body: 'Send an institutional onboarding inquiry or verification support question directly to the platform team.',
        padding: 28,
      };
    }
    if (type === 'gallery') return { type: 'gallery', heading: 'Campus Gallery', columns: 3, padding: 32, gallery: [] };
    if (type === 'cta_buttons') return { type: 'cta_buttons', heading: 'Ready to Enroll?', body: 'Submit an online admission application or verify an official document.', buttonText: 'Open Portal', buttonUrl: '/krr-portal/', padding: 32 };
    if (type === 'shortcode_embed') return { type: 'shortcode_embed', shortcode: 'krr_school_directory', padding: 24 };
    return { type: 'text', heading: 'Section Heading', body: 'Edit section text here.', imageUrl: '', padding: 28, columns: 1 };
  }

  function renderCanvas() {
    canvas.innerHTML = '';
    if (state.blocks.length === 0) {
      var emptyMsg = document.createElement('p');
      emptyMsg.style.color = '#64748b';
      emptyMsg.style.textAlign = 'center';
      emptyMsg.style.padding = '40px';
      emptyMsg.textContent = 'No sections yet. Use the left palette or starter templates to build this page.';
      canvas.appendChild(emptyMsg);
      return;
    }

    state.blocks.forEach(function (blk, idx) {
      var card = document.createElement('div');
      card.className = 'krr-vb-block' + (idx === state.selectedIdx ? ' is-selected' : '');
      card.setAttribute('draggable', 'true');
      card.addEventListener('dragstart', function () { state.dragIdx = idx; });
      card.addEventListener('dragover', function (e) { e.preventDefault(); });
      card.addEventListener('drop', function (e) {
        e.preventDefault();
        if (state.dragIdx >= 0 && state.dragIdx !== idx) {
          var moved = state.blocks.splice(state.dragIdx, 1)[0];
          state.blocks.splice(idx, 0, moved);
          state.selectedIdx = idx;
          renderCanvas();
          renderInspector();
        }
      });

      var bar = document.createElement('div');
      bar.className = 'krr-vb-block-bar';
      var titleSpan = document.createElement('span');
      titleSpan.textContent = '#' + (idx + 1) + ' — ' + String(blk.type || 'text').toUpperCase();
      bar.appendChild(titleSpan);

      var btns = document.createElement('span');
      var up = document.createElement('button');
      up.type = 'button'; up.className = 'button button-small'; up.textContent = 'Up';
      up.disabled = idx === 0;
      up.onclick = function (e) {
        e.stopPropagation();
        if (idx > 0) {
          var t = state.blocks[idx - 1];
          state.blocks[idx - 1] = state.blocks[idx];
          state.blocks[idx] = t;
          state.selectedIdx = idx - 1;
          renderCanvas();
          renderInspector();
        }
      };

      var down = document.createElement('button');
      down.type = 'button'; down.className = 'button button-small'; down.textContent = 'Down';
      down.disabled = idx >= state.blocks.length - 1;
      down.onclick = function (e) {
        e.stopPropagation();
        if (idx < state.blocks.length - 1) {
          var t = state.blocks[idx + 1];
          state.blocks[idx + 1] = state.blocks[idx];
          state.blocks[idx] = t;
          state.selectedIdx = idx + 1;
          renderCanvas();
          renderInspector();
        }
      };

      var dup = document.createElement('button');
      dup.type = 'button'; dup.className = 'button button-small'; dup.textContent = 'Duplicate';
      dup.onclick = function (e) {
        e.stopPropagation();
        var copy = JSON.parse(JSON.stringify(blk));
        state.blocks.splice(idx + 1, 0, copy);
        state.selectedIdx = idx + 1;
        renderCanvas();
        renderInspector();
      };

      var del = document.createElement('button');
      del.type = 'button'; del.className = 'button button-small'; del.textContent = 'Remove';
      del.onclick = function (e) {
        e.stopPropagation();
        state.blocks.splice(idx, 1);
        if (state.selectedIdx >= state.blocks.length) state.selectedIdx = state.blocks.length - 1;
        renderCanvas();
        renderInspector();
      };

      btns.appendChild(up);
      btns.appendChild(document.createTextNode(' '));
      btns.appendChild(down);
      btns.appendChild(document.createTextNode(' '));
      btns.appendChild(dup);
      btns.appendChild(document.createTextNode(' '));
      btns.appendChild(del);
      bar.appendChild(btns);
      card.appendChild(bar);

      var summary = document.createElement('div');
      summary.textContent = blk.heading || blk.shortcode || '(Section)';
      card.appendChild(summary);

      card.addEventListener('click', function () {
        state.selectedIdx = idx;
        renderCanvas();
        renderInspector();
      });
      canvas.appendChild(card);
    });
  }

  function openMediaPicker(onSelect) {
    if (!window.wp || !wp.media) return;
    var frame = wp.media({ title: 'Select School / Campus Media', multiple: false, library: { type: 'image' } });
    frame.on('select', function () {
      var att = frame.state().get('selection').first().toJSON();
      onSelect(att);
    });
    frame.open();
  }

  function renderInspector() {
    if (state.selectedIdx < 0 || !state.blocks[state.selectedIdx]) {
      inspector.textContent = 'Select a section on the canvas to edit headings, media, links, and layout.';
      return;
    }
    var blk = state.blocks[state.selectedIdx];
    inspector.innerHTML = '';
    var wrap = document.createElement('div');
    wrap.className = 'krr-vb-field-group';

    function addInput(label, prop, isTextarea, inputType) {
      var lbl = document.createElement('label');
      lbl.textContent = label;
      var el = document.createElement(isTextarea ? 'textarea' : 'input');
      if (!isTextarea) el.type = inputType || 'text';
      el.value = blk[prop] !== undefined && blk[prop] !== null ? blk[prop] : '';
      el.oninput = function () {
        blk[prop] = inputType === 'number' ? Number(el.value || 0) : el.value;
        renderCanvas();
      };
      lbl.appendChild(el);
      wrap.appendChild(lbl);
    }

    if (blk.type === 'shortcode_embed') {
      var lbl = document.createElement('label');
      lbl.textContent = 'KRR Module Shortcode';
      var sel = document.createElement('select');
      SHORTCODES.forEach(function (sc) {
        var opt = document.createElement('option');
        opt.value = sc;
        opt.textContent = '[' + sc + ']';
        if (blk.shortcode === sc) opt.selected = true;
        sel.appendChild(opt);
      });
      sel.onchange = function () { blk.shortcode = sel.value; renderCanvas(); };
      lbl.appendChild(sel);
      wrap.appendChild(lbl);
    } else {
      addInput('Heading', 'heading', false);
      if (['text', 'hero', 'cta_buttons', 'contact_form'].indexOf(blk.type) !== -1) {
        addInput('Body Text', 'body', true);
      }
      if (blk.type === 'hero' || blk.type === 'cta_buttons') {
        addInput('Button Label', 'buttonText', false);
        addInput('Button Link URL', 'buttonUrl', false);
      }
      if (blk.type === 'hero' || blk.type === 'text') {
        addInput('Image URL', 'imageUrl', false);
        var mediaBtn = document.createElement('button');
        mediaBtn.type = 'button'; mediaBtn.className = 'button'; mediaBtn.textContent = 'Choose from WP Media Library';
        mediaBtn.onclick = function () {
          openMediaPicker(function (att) { blk.imageUrl = att.url; blk.imageAlt = att.alt || att.title; renderInspector(); });
        };
        wrap.appendChild(mediaBtn);
      }
      if (blk.type === 'gallery') {
        var addImgBtn = document.createElement('button');
        addImgBtn.type = 'button'; addImgBtn.className = 'button'; addImgBtn.textContent = '+ Add Image to Gallery';
        addImgBtn.onclick = function () {
          openMediaPicker(function (att) { blk.gallery = blk.gallery || []; blk.gallery.push({ url: att.url, alt: att.alt || att.title }); renderInspector(); });
        };
        wrap.appendChild(addImgBtn);

        (blk.gallery || []).forEach(function (im, gIdx) {
          var row = document.createElement('div');
          row.style.display = 'flex';
          row.style.justifyContent = 'space-between';
          row.style.alignItems = 'center';
          row.style.gap = '6px';
          var cap = document.createElement('span');
          cap.textContent = im.alt || im.url;
          cap.style.overflow = 'hidden';
          cap.style.textOverflow = 'ellipsis';
          cap.style.whiteSpace = 'nowrap';
          var rm = document.createElement('button');
          rm.type = 'button'; rm.className = 'button button-small'; rm.textContent = 'Remove';
          rm.onclick = function () { blk.gallery.splice(gIdx, 1); renderInspector(); };
          row.appendChild(cap);
          row.appendChild(rm);
          wrap.appendChild(row);
        });
      }

      if (['columns', 'stats_strip', 'curriculum_pathways', 'faq_accordion', 'pricing_plans'].indexOf(blk.type) !== -1) {
        if (blk.type !== 'faq_accordion') {
          var colLbl = document.createElement('label');
          colLbl.textContent = 'Columns';
          var colSel = document.createElement('select');
          [1, 2, 3].forEach(function (c) {
            var opt = document.createElement('option');
            opt.value = String(c);
            opt.textContent = String(c) + (c === 1 ? ' Column' : ' Columns');
            if (Number(blk.columns || 3) === c) opt.selected = true;
            colSel.appendChild(opt);
          });
          colSel.onchange = function () { blk.columns = Number(colSel.value); };
          colLbl.appendChild(colSel);
          wrap.appendChild(colLbl);
        }

        blk.items = Array.isArray(blk.items) ? blk.items : [];
        var itemsHdr = document.createElement('strong');
        itemsHdr.textContent = blk.type === 'faq_accordion' ? 'FAQ Items (leave empty to pull live platform FAQs)' : 'Section Cards / Items';
        wrap.appendChild(itemsHdr);

        blk.items.forEach(function (item, iIdx) {
          var box = document.createElement('div');
          box.style.border = '1px solid #cbd5e1';
          box.style.padding = '8px';
          box.style.borderRadius = '6px';
          box.style.background = '#f8fafc';

          var tLbl = document.createElement('label');
          tLbl.textContent = blk.type === 'faq_accordion' ? 'Question' : 'Card Title';
          var tInp = document.createElement('input');
          tInp.type = 'text';
          tInp.value = item.title || '';
          tInp.oninput = function () { item.title = tInp.value; };
          tLbl.appendChild(tInp);

          var bLbl = document.createElement('label');
          bLbl.textContent = blk.type === 'faq_accordion' ? 'Answer' : 'Card Description';
          var bInp = document.createElement('textarea');
          bInp.rows = 2;
          bInp.value = item.text || '';
          bInp.oninput = function () { item.text = bInp.value; };
          bLbl.appendChild(bInp);

          var rmBtn = document.createElement('button');
          rmBtn.type = 'button'; rmBtn.className = 'button button-small'; rmBtn.textContent = 'Remove Item';
          rmBtn.onclick = function () { blk.items.splice(iIdx, 1); renderInspector(); };

          box.appendChild(tLbl);
          box.appendChild(bLbl);
          box.appendChild(rmBtn);
          wrap.appendChild(box);
        });

        var addItemBtn = document.createElement('button');
        addItemBtn.type = 'button'; addItemBtn.className = 'button'; addItemBtn.textContent = '+ Add Item';
        addItemBtn.onclick = function () {
          blk.items.push({ title: 'New Item', text: 'Description text...' });
          renderInspector();
        };
        wrap.appendChild(addItemBtn);
      }
    }

    addInput('Section Padding (px, 12–96)', 'padding', false, 'number');
    addInput('Background Hex (optional)', 'bgColor', false);
    inspector.appendChild(wrap);
  }

  function loadPage(pageId) {
    state.currentPageId = pageId;
    api('pages/' + pageId).then(function (pg) {
      state.blocks = Array.isArray(pg.blocks) ? pg.blocks : [];
      state.selectedIdx = state.blocks.length > 0 ? 0 : -1;
      document.getElementById('krr-vb-page-title').value = pg.title || '';
      document.getElementById('krr-vb-page-status').value = pg.status || 'publish';
      document.getElementById('krr-vb-set-home').checked = Boolean(pg.is_front_page);
      document.getElementById('krr-vb-seo-title').value = (pg.seo && pg.seo.title) || '';
      document.getElementById('krr-vb-seo-desc').value = (pg.seo && pg.seo.description) || '';
      document.getElementById('krr-vb-seo-og').value = (pg.seo && pg.seo.og_image) || '';
      var canonicalEl = document.getElementById('krr-vb-seo-canonical');
      if (canonicalEl) canonicalEl.value = (pg.seo && pg.seo.canonical_url) || '';
      var schemaEl = document.getElementById('krr-vb-seo-schema');
      if (schemaEl) schemaEl.value = (pg.seo && pg.seo.schema_type) || 'WebPage';
      document.getElementById('krr-vb-preview-link').href = pg.preview_url || pg.permalink || '#';

      var revList = document.getElementById('krr-vb-revisions');
      revList.innerHTML = '';
      (pg.revisions || []).forEach(function (r) {
        var li = document.createElement('li');
        li.textContent = '#' + r.id + ' (' + r.created_at + ') ';
        var revBtn = document.createElement('button');
        revBtn.type = 'button'; revBtn.className = 'button button-small'; revBtn.textContent = 'Revert';
        revBtn.onclick = function () {
          api('pages/' + pageId + '/revert/' + r.id, { method: 'POST' }).then(function (res) {
            state.blocks = res.blocks || [];
            state.selectedIdx = state.blocks.length > 0 ? 0 : -1;
            renderCanvas();
            renderInspector();
            setStatus(res.message);
          });
        };
        li.appendChild(revBtn);
        revList.appendChild(li);
      });

      renderCanvas();
      renderInspector();
      setStatus('Loaded page #' + pageId);
    }).catch(function (err) { setStatus(err.message, true); });
  }

  function loadWorkspace() {
    api('workspace').then(function (ws) {
      state.pages = ws.pages || [];
      state.templates = ws.templates || [];
      state.starterTemplates = ws.starter_templates || [];
      pageSelect.innerHTML = '';
      state.pages.forEach(function (p) {
        var opt = document.createElement('option');
        opt.value = p.id;
        opt.textContent = p.title + ' (' + p.status + ')';
        pageSelect.appendChild(opt);
      });

      var starterBox = document.getElementById('krr-vb-starter-templates');
      if (starterBox) {
        starterBox.innerHTML = '';
        state.starterTemplates.forEach(function (st) {
          var b = document.createElement('button');
          b.type = 'button'; b.className = 'button'; b.style.width = '100%'; b.style.marginBottom = '4px';
          b.textContent = st.title;
          b.onclick = function () {
            state.blocks = JSON.parse(JSON.stringify(st.blocks || []));
            state.selectedIdx = state.blocks.length > 0 ? 0 : -1;
            renderCanvas();
            renderInspector();
            setStatus('Loaded starter layout "' + st.title + '" (Save Draft or Publish Live to keep).');
          };
          starterBox.appendChild(b);
        });
      }

      var tplBox = document.getElementById('krr-vb-templates-list');
      tplBox.innerHTML = '';
      state.templates.forEach(function (t) {
        var b = document.createElement('button');
        b.type = 'button'; b.className = 'button'; b.style.width = '100%'; b.style.marginBottom = '4px';
        b.textContent = 'Apply: ' + t.title;
        b.onclick = function () {
          state.blocks = JSON.parse(JSON.stringify(t.blocks || []));
          state.selectedIdx = state.blocks.length > 0 ? 0 : -1;
          renderCanvas();
          renderInspector();
          setStatus('Applied template "' + t.title + '" (save/publish to persist).');
        };
        tplBox.appendChild(b);
      });

      if (ws.global_styles) {
        document.getElementById('krr-vb-color-primary').value = ws.global_styles.primary_color || '#0f2942';
        document.getElementById('krr-vb-color-accent').value = ws.global_styles.accent_color || '#047857';
        document.getElementById('krr-vb-header-cta').value = ws.global_styles.header_cta_label || '';
        document.getElementById('krr-vb-header-url').value = ws.global_styles.header_cta_url || '';
        document.getElementById('krr-vb-footer-tagline').value = ws.global_styles.footer_tagline || '';
      }

      if (state.pages.length > 0) loadPage(state.pages[0].id);
      else setStatus('No pages yet. Click "+ Create Page" to create one.');
    }).catch(function (err) { setStatus(err.message, true); });
  }

  pageSelect.addEventListener('change', function () {
    if (pageSelect.value) loadPage(Number(pageSelect.value));
  });

  document.querySelectorAll('.krr-vb-add').forEach(function (btn) {
    btn.addEventListener('click', function () {
      state.blocks.push(defaultBlock(btn.getAttribute('data-type')));
      state.selectedIdx = state.blocks.length - 1;
      renderCanvas();
      renderInspector();
    });
  });

  document.querySelectorAll('.krr-vb-devices button').forEach(function (btn) {
    btn.addEventListener('click', function () {
      document.querySelectorAll('.krr-vb-devices button').forEach(function (b) { b.classList.remove('active'); });
      btn.classList.add('active');
      canvas.className = 'krr-vb-canvas krr-vb-device-' + btn.getAttribute('data-device');
    });
  });

  document.getElementById('krr-vb-new-page').addEventListener('click', function () {
    var titleEl = document.getElementById('krr-vb-new-page-title');
    var title = (titleEl.value || '').trim();
    if (!title) { setStatus('Enter a page title first.', true); titleEl.focus(); return; }
    api('pages', { method: 'POST', body: JSON.stringify({ title: title, blocks: [defaultBlock('hero')] }) })
      .then(function (res) { titleEl.value = ''; setStatus('Created page "' + res.title + '"'); loadWorkspace(); })
      .catch(function (err) { setStatus(err.message, true); });
  });

  function gatherSeo() {
    var canonicalEl = document.getElementById('krr-vb-seo-canonical');
    var schemaEl = document.getElementById('krr-vb-seo-schema');
    return {
      title: document.getElementById('krr-vb-seo-title').value,
      description: document.getElementById('krr-vb-seo-desc').value,
      og_image: document.getElementById('krr-vb-seo-og').value,
      canonical_url: canonicalEl ? canonicalEl.value : '',
      schema_type: schemaEl ? schemaEl.value : 'WebPage',
    };
  }

  document.getElementById('krr-vb-save-draft').addEventListener('click', function () {
    if (!state.currentPageId) return;
    api('pages/' + state.currentPageId + '/draft', {
      method: 'POST',
      body: JSON.stringify({ blocks: state.blocks, seo: gatherSeo() }),
    }).then(function (r) { setStatus(r.message); }).catch(function (e) { setStatus(e.message, true); });
  });

  document.getElementById('krr-vb-publish').addEventListener('click', function () {
    if (!state.currentPageId) return;
    setStatus('Publishing to live WordPress database...');
    api('pages/' + state.currentPageId + '/publish', {
      method: 'POST',
      body: JSON.stringify({
        title: document.getElementById('krr-vb-page-title').value,
        status: document.getElementById('krr-vb-page-status').value,
        set_as_homepage: document.getElementById('krr-vb-set-home').checked,
        blocks: state.blocks,
        seo: gatherSeo(),
      }),
    }).then(function (r) {
      setStatus('Published live (Revision #' + r.revision_id + '): ' + r.permalink);
      loadPage(state.currentPageId);
    }).catch(function (e) { setStatus(e.message, true); });
  });

  document.getElementById('krr-vb-save-template').addEventListener('click', function () {
    var tplEl = document.getElementById('krr-vb-template-title');
    var title = (tplEl.value || '').trim();
    if (!title) { setStatus('Enter a template name first.', true); tplEl.focus(); return; }
    api('templates', { method: 'POST', body: JSON.stringify({ kind: 'template', title: title, blocks: state.blocks }) })
      .then(function () { tplEl.value = ''; setStatus('Saved reusable template "' + title + '"'); loadWorkspace(); })
      .catch(function (e) { setStatus(e.message, true); });
  });

  document.getElementById('krr-vb-save-styles').addEventListener('click', function () {
    api('global-styles', {
      method: 'POST',
      body: JSON.stringify({
        primary_color: document.getElementById('krr-vb-color-primary').value,
        accent_color: document.getElementById('krr-vb-color-accent').value,
        header_cta_label: document.getElementById('krr-vb-header-cta').value,
        header_cta_url: document.getElementById('krr-vb-header-url').value,
        footer_tagline: document.getElementById('krr-vb-footer-tagline').value,
      }),
    }).then(function () { setStatus('Global styles & header/footer saved.'); }).catch(function (e) { setStatus(e.message, true); });
  });

  loadWorkspace();
})();
