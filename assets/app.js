/* ==========================================================================
   刘欣怡 · 个人网站交互脚本（外链版 assets/app.js）
   - 与原内联脚本行为一致：导航阴影 / 移动端菜单 / 平滑滚动 / 项目筛选 /
     入场动画 / 数字滚动 / 点击更换头像
   - 增强点：
     1. 全部节点做空值保护（任一元素缺失不会让整页脚本崩掉）
     2. 支持 prefers-reduced-motion：动效降级为直接显示
     3. 无 JS 时内容仍可见（配合 .js 类，见 style.css）
     4. 头像上传先压缩：等比缩到 512px 内 → WebP(质量 .82)，约 30~60KB，
        不再把手机原图（几 MB）base64 塞进 localStorage
     5. 移动端菜单同步 aria-expanded
     6. localStorage 写入失败（配额满 / 无痕模式）会明确提示
   ========================================================================== */
(function () {
  "use strict";

  var byId = function (id) { return document.getElementById(id); };
  var mq = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
  var reduceMotion = !!(mq && mq.matches);

  /* ---------------- 导航栏：滚动阴影 ---------------- */
  var navbar = byId("navbar");
  if (navbar) {
    var onScroll = function () {
      if (window.scrollY > 50) navbar.classList.add("scrolled");
      else navbar.classList.remove("scrolled");
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
  }

  /* ---------------- 站内锚点：平滑滚动（含导航菜单） ---------------- */
  var navHeight = function () { return navbar ? navbar.offsetHeight : 0; };

  function scrollToHash(hash) {
    var target = hash && hash.length > 1 ? document.querySelector(hash) : null;
    if (!target) return false;
    var top = target.getBoundingClientRect().top + window.pageYOffset - navHeight() - 10;
    if (reduceMotion) window.scrollTo(0, top);
    else window.scrollTo({ top: top, behavior: "smooth" });
    return true;
  }

  document.querySelectorAll('a[href^="#"]').forEach(function (link) {
    link.addEventListener("click", function (event) {
      var hash = link.getAttribute("href");
      if (!hash || hash === "#") return;
      if (scrollToHash(hash)) event.preventDefault();
      closeMenu();
    });
  });

  /* ---------------- 移动端菜单 ---------------- */
  var navToggle = byId("navToggle");
  var navLinks = byId("navLinks");

  function closeMenu() {
    if (!navLinks || !navToggle) return;
    navLinks.classList.remove("show");
    navToggle.setAttribute("aria-expanded", "false");
  }

  if (navToggle && navLinks) {
    navToggle.setAttribute("aria-expanded", "false");
    navToggle.addEventListener("click", function () {
      var open = navLinks.classList.toggle("show");
      navToggle.setAttribute("aria-expanded", open ? "true" : "false");
    });
  }

  /* ---------------- 项目筛选 ---------------- */
  var filterButtons = document.querySelectorAll(".filter-btn");
  var projectCards = document.querySelectorAll(".project-card");
  if (filterButtons.length && projectCards.length) {
    filterButtons.forEach(function (button) {
      button.addEventListener("click", function () {
        filterButtons.forEach(function (other) { other.classList.remove("active"); });
        button.classList.add("active");
        var filter = button.dataset.filter;
        projectCards.forEach(function (card) {
          if (filter === "all" || card.dataset.cat === filter) {
            card.classList.remove("hidden");
            if (!reduceMotion) card.style.animation = "fadeIn .4s ease";
          } else {
            card.classList.add("hidden");
          }
        });
      });
    });
  }

  /* ---------------- 入场动画 ---------------- */
  var fadeItems = document.querySelectorAll(".fade-up");
  if (reduceMotion || !("IntersectionObserver" in window)) {
    fadeItems.forEach(function (item) { item.classList.add("in"); });
  } else {
    var fadeObserver = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add("in");
          fadeObserver.unobserve(entry.target);
        }
      });
    }, { threshold: 0.1, rootMargin: "0px 0px -50px 0px" });
    fadeItems.forEach(function (item) { fadeObserver.observe(item); });
  }

  /* ---------------- 数字滚动 ---------------- */
  var counters = document.querySelectorAll("[data-count]");
  function runCounter(el) {
    var target = parseInt(el.dataset.count, 10);
    if (!isFinite(target)) return;
    if (reduceMotion) { el.textContent = String(target); return; }
    var current = 0;
    var step = target / 40;
    var tick = function () {
      current += step;
      if (current < target) {
        el.textContent = String(Math.ceil(current));
        requestAnimationFrame(tick);
      } else {
        el.textContent = String(target);
      }
    };
    tick();
  }
  if (counters.length) {
    if (reduceMotion || !("IntersectionObserver" in window)) {
      counters.forEach(runCounter);
    } else {
      var counterObserver = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            runCounter(entry.target);
            counterObserver.unobserve(entry.target);
          }
        });
      }, { threshold: 0.5 });
      counters.forEach(function (c) { counterObserver.observe(c); });
    }
  }

  /* ---------------- 头像更换（压缩后本地保存） ---------------- */
  (function () {
    var wrap = byId("avatarUpload");
    var fileInput = byId("avatarFileInput");
    var placeholder = byId("avatarPlaceholder");
    var resetBtn = byId("avatarReset");
    if (!wrap || !fileInput || !placeholder || !resetBtn) return;

    var STORAGE_KEY = "portfolio_avatar";
    var MAX_SIDE = 512;
    var QUALITY = 0.82;

    function pickType(canvas) {
      // 浏览器支持 WebP 就用 WebP，否则退回 JPEG
      try {
        return canvas.toDataURL("image/webp").indexOf("data:image/webp") === 0
          ? "image/webp" : "image/jpeg";
      } catch (e) {
        return "image/jpeg";
      }
    }

    function compress(file, done) {
      var url = URL.createObjectURL(file);
      var image = new Image();
      image.onload = function () {
        try {
          var scale = Math.min(1, MAX_SIDE / Math.max(image.width, image.height));
          var width = Math.max(1, Math.round(image.width * scale));
          var height = Math.max(1, Math.round(image.height * scale));
          var canvas = document.createElement("canvas");
          canvas.width = width;
          canvas.height = height;
          var ctx = canvas.getContext("2d");
          ctx.drawImage(image, 0, 0, width, height);
          var dataUrl = canvas.toDataURL(pickType(canvas), QUALITY);
          URL.revokeObjectURL(url);
          done(dataUrl);
        } catch (e) {
          URL.revokeObjectURL(url);
          done(null);
        }
      };
      image.onerror = function () {
        URL.revokeObjectURL(url);
        done(null);
      };
      image.src = url;
    }

    var saved = null;
    try { saved = localStorage.getItem(STORAGE_KEY); } catch (e) { saved = null; }
    if (saved) applyImage(saved);

    wrap.addEventListener("click", function (event) {
      if (event.target === resetBtn) return;
      fileInput.click();
    });

    resetBtn.addEventListener("click", function (event) {
      event.stopPropagation();
      removeImage();
    });

    fileInput.addEventListener("change", function (event) {
      var file = event.target.files && event.target.files[0];
      if (!file) return;
      if (!/^image\//.test(file.type)) { alert("请选择图片文件（jpg、png、webp 等）"); return; }
      if (file.size > 20 * 1024 * 1024) { alert("图片大小请控制在 20MB 以内"); return; }
      compress(file, function (dataUrl) {
        if (!dataUrl) { alert("这张图片读取失败，换一张试试？"); return; }
        applyImage(dataUrl);
        try {
          localStorage.setItem(STORAGE_KEY, dataUrl);
        } catch (e) {
          alert("头像已更新，但浏览器本地存储写入失败，刷新后会恢复默认头像。");
        }
      });
      fileInput.value = "";
    });

    function applyImage(dataUrl) {
      var old = wrap.querySelector(".avatar-photo");
      if (old) old.remove();
      var image = document.createElement("img");
      image.src = dataUrl;
      image.className = "avatar-photo";
      image.alt = "个人照片";
      image.decoding = "async";
      wrap.insertBefore(image, wrap.firstChild);
      placeholder.style.display = "none";
      resetBtn.classList.add("show");
    }

    function removeImage() {
      var old = wrap.querySelector(".avatar-photo");
      if (old) old.remove();
      placeholder.style.display = "";
      resetBtn.classList.remove("show");
      try { localStorage.removeItem(STORAGE_KEY); } catch (e) {}
    }
  })();
})();
