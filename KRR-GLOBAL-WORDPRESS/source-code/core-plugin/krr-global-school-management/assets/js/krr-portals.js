(function () {
  var cfg = window.KrrPortalConfig || { restBase: '/wp-json/krr-global/v1/', nonce: '' };

  document.querySelectorAll('.krr-tabs-root').forEach(function (root) {
    var btns = root.querySelectorAll('.krr-tab-btn');
    var panels = root.querySelectorAll('.krr-tab-panel');
    btns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        var target = btn.getAttribute('data-tab');
        btns.forEach(function (b) {
          b.classList.toggle('is-active', b === btn);
        });
        panels.forEach(function (p) {
          p.classList.toggle('is-active', p.getAttribute('data-panel') === target);
        });
      });
    });
  });

  document.querySelectorAll('.krr-ajax-form').forEach(function (form) {
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var endpoint = form.getAttribute('data-endpoint');
      var statusEl = form.querySelector('.krr-form-status');
      if (!endpoint || !statusEl) return;

      var hasFile = !!form.querySelector('input[type="file"]');
      var fetchOptions = {
        method: 'POST',
        headers: {
          'X-WP-Nonce': cfg.nonce || ''
        }
      };

      if (hasFile) {
        fetchOptions.body = new FormData(form);
      } else {
        var payload = {};
        new FormData(form).forEach(function (val, key) {
          payload[key] = val;
        });
        fetchOptions.headers['Content-Type'] = 'application/json';
        fetchOptions.body = JSON.stringify(payload);
      }

      statusEl.textContent = 'Submitting...';
      statusEl.style.color = '#0f2942';

      fetch(cfg.restBase + endpoint, fetchOptions)
        .then(function (r) {
          return r.json().then(function (d) {
            return { ok: r.ok, data: d };
          });
        })
        .then(function (res) {
          if (!res.ok) {
            statusEl.style.color = '#b91c1c';
            statusEl.textContent = res.data.error || res.data.message || 'Request failed.';
            return;
          }
          statusEl.style.color = '#047857';
          var d = res.data || {};
          if (d.api_key) {
            statusEl.textContent = 'Live API Key Issued (copy now): ' + d.api_key;
          } else if (d.application && d.application.application_number) {
            var app = d.application;
            var msg = app.school_name + ' [' + app.application_number + '] — Status: ' + app.status;
            if (app.school_slug) msg += ' | School Slug: ' + app.school_slug;
            if (app.info_request_message) msg += ' | Requested Info: ' + app.info_request_message;
            if (app.rejection_reason) msg += ' | Reason: ' + app.rejection_reason;
            statusEl.textContent = msg;
          } else if (d.reference_code) {
            statusEl.textContent = 'Inquiry received. Reference: ' + d.reference_code;
          } else if (d.order_ref) {
            statusEl.textContent = 'Developer order recorded: ' + d.order_ref + ' (Pending Super Admin verification)';
          } else if (d.message) {
            statusEl.textContent = d.message;
          } else {
            var ref = d.application_number || d.application_ref || d.submission_ref || d.verification_code || d.status || 'Saved';
            statusEl.textContent = 'Success: ' + ref;
          }
          if (!form.getAttribute('data-no-reset')) {
            form.reset();
          }
        })
        .catch(function () {
          statusEl.style.color = '#b91c1c';
          statusEl.textContent = 'Network error. Please try again.';
        });
    });
  });

  document.querySelectorAll('.krr-verify-box').forEach(function (box) {
    var form = box.querySelector('.krr-verify-form');
    var out = box.querySelector('.krr-verify-result');
    if (!form || !out) return;

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var code = (form.code.value || '').trim();
      if (!code) return;
      out.textContent = 'Verifying official record...';
      out.style.color = '#0f2942';

      fetch(cfg.restBase + 'public/verify/' + encodeURIComponent(code))
        .then(function (r) {
          return r.json();
        })
        .then(function (data) {
          if (data && data.verified) {
            out.style.color = '#047857';
            var rec = data.receipt || data.reportCard || {};
            out.textContent =
              'VERIFIED OFFICIAL DOCUMENT' +
              (rec.school_name ? ' — ' + rec.school_name : '') +
              (rec.student_name ? ' (' + rec.student_name + ')' : '') +
              (rec.amount ? ' | ' + rec.amount + ' ' + (rec.currency || '') : '') +
              (rec.weighted_average ? ' | Avg: ' + rec.weighted_average : '');
          } else {
            out.style.color = '#b91c1c';
            out.textContent = (data && data.error) || 'Verification code not found.';
          }
        })
        .catch(function () {
          out.style.color = '#b91c1c';
          out.textContent = 'Unable to contact verification service.';
        });
    });
  });
})();
