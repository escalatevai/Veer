// Connect the landing page buttons and form to the real Veer app.
//
// The form sends the same requests as the Veer sign-in screen:
//   POST /api/auth/login   { email, password }
//   POST /api/auth/signup  { email, password, name, workspace }
// so this page must be served from the same origin as the Veer Worker API.
//
// Path of the Veer app to open after a successful sign-in or sign-up.
// Change this if the app lives at another path on the same origin.
var VEER_APP_PATH = "/";

(function () {
  var form = document.getElementById("auth-form");
  if (!form) return;

  var mode = "login";
  var busy = false;

  var title = document.getElementById("auth-title");
  var sub = document.getElementById("auth-sub");
  var nameField = document.getElementById("field-name");
  var workspaceField = document.getElementById("field-workspace");
  var nameInput = document.getElementById("name");
  var workspaceInput = document.getElementById("workspace");
  var emailInput = document.getElementById("email");
  var passwordInput = document.getElementById("password");
  var passwordLabel = document.getElementById("password-label");
  var message = document.getElementById("auth-message");
  var submit = document.getElementById("auth-submit");
  var submitLabel = document.getElementById("auth-submit-label");
  var switchBtn = document.getElementById("auth-switch");

  function lang() {
    return document.documentElement.dataset.lang || "en";
  }

  function t(key) {
    var dict = typeof translations !== "undefined" ? translations[lang()] : null;
    return (dict && dict[key]) || "";
  }

  function showMessage(text) {
    message.textContent = text;
    message.hidden = false;
  }

  function hideMessage() {
    message.textContent = "";
    message.hidden = true;
  }

  function setBusy(next) {
    busy = next;
    submit.disabled = busy;
    if (busy) {
      submitLabel.textContent = t("authBusy");
    } else if (typeof applyLanguage === "function") {
      applyLanguage(lang());
    }
  }

  function setMode(next) {
    mode = next === "signup" ? "signup" : "login";
    var signup = mode === "signup";

    title.setAttribute("data-i18n", signup ? "signTitleSignup" : "signTitle");
    sub.setAttribute("data-i18n", signup ? "signSubSignup" : "signSub");
    passwordLabel.setAttribute("data-i18n", signup ? "labelPasswordNew" : "labelPassword");
    submitLabel.setAttribute("data-i18n", signup ? "btnCreate" : "btnSignIn");
    switchBtn.setAttribute("data-i18n", signup ? "authSwitchToLogin" : "authSwitchToSignup");

    nameField.hidden = !signup;
    workspaceField.hidden = !signup;
    nameInput.required = signup;
    workspaceInput.required = signup;
    passwordInput.minLength = signup ? 10 : 1;
    passwordInput.autocomplete = signup ? "new-password" : "current-password";

    hideMessage();
    if (typeof applyLanguage === "function") applyLanguage(lang());
  }

  function errorText(status, serverMessage) {
    if (status === 401) return t("authErrorInvalid");
    if (status === 403) return t("authErrorClosed");
    if (status === 409) return t("authErrorExists");
    if (status === 429) return t("authErrorRateLimit");
    if (status === 404) return t("authErrorNetwork");
    if (status === 400 && serverMessage) return serverMessage;
    if (status >= 500 || !status) return t("authErrorNetwork");
    return serverMessage || t("authErrorGeneric");
  }

  // The two call-to-action buttons open the card in the right mode.
  document.querySelectorAll("[data-auth-mode]").forEach(function (btn) {
    btn.addEventListener("click", function (e) {
      e.preventDefault();
      setMode(btn.getAttribute("data-auth-mode"));
      document.getElementById("signin").scrollIntoView({ behavior: "smooth", block: "center" });
      var target = mode === "signup" ? nameInput : emailInput;
      target.focus({ preventScroll: true });
    });
  });

  switchBtn.addEventListener("click", function () {
    setMode(mode === "signup" ? "login" : "signup");
    (mode === "signup" ? nameInput : emailInput).focus();
  });

  form.addEventListener("input", hideMessage);

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    if (busy) return;
    if (!form.reportValidity()) return;
    if (mode === "signup") {
      if (passwordInput.value.length < 10) {
        showMessage(t("authErrorPasswordShort"));
        passwordInput.focus();
        return;
      }
      if (workspaceInput.value.trim().length < 2) {
        showMessage(t("authErrorWorkspaceShort"));
        workspaceInput.focus();
        return;
      }
    }

    var payload =
      mode === "signup"
        ? {
            name: nameInput.value.trim(),
            workspace: workspaceInput.value.trim(),
            email: emailInput.value.trim(),
            password: passwordInput.value,
          }
        : {
            email: emailInput.value.trim(),
            password: passwordInput.value,
          };

    setBusy(true);

    fetch("/api/auth/" + mode, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
      credentials: "same-origin",
    })
      .then(function (res) {
        return res.text().then(function (text) {
          var data = null;
          try {
            data = text ? JSON.parse(text) : null;
          } catch (err) {
            data = null;
          }
          if (res.ok) {
            window.location.href = VEER_APP_PATH;
            return;
          }
          setBusy(false);
          showMessage(errorText(res.status, data && data.error));
        });
      })
      .catch(function () {
        setBusy(false);
        showMessage(t("authErrorNetwork"));
      });
  });

  setMode("login");
})();
