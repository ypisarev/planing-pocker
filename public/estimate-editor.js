const editorText = {
  uk: {
    title: "Варіанти оцінок", sort: "↑ За зростанням", add: "Додати",
    remove: "Видалити",
    placeholder: "30m, 5h, 2d або 13",
    hint: "Перетягуйте оцінки, щоб змінити порядок. Для сортування 1d = 8h, 1w = 5d.",
    tooFew: "Додайте щонайменше два варіанти.", tooMany: "Максимум " + Estimates.maxOptions + " варіанти.",
    duplicate: "Такий варіант уже є.", invalid: "Введіть оцінку.",
    running: "Під час голосування варіанти змінювати не можна.",
    forbidden: "Лише активний PM може змінювати оцінки. Увійдіть повторно за посиланням PM.",
    failed: "Не вдалося зберегти оцінки. Спробуйте ще раз."
  },
  en: {
    title: "Estimate options", sort: "↑ Sort ascending", add: "Add",
    remove: "Remove",
    placeholder: "30m, 5h, 2d or 13",
    hint: "Drag estimates to reorder them. Sorting uses 1d = 8h and 1w = 5d.",
    tooFew: "Add at least two options.", tooMany: "Use up to " + Estimates.maxOptions + " options.",
    duplicate: "This option already exists.", invalid: "Enter an estimate.",
    running: "Estimates cannot be changed during voting.",
    forbidden: "Only the active PM can edit estimates. Rejoin using the PM link.",
    failed: "Could not save estimates. Please try again."
  }
};

function createEstimateEditor(root, lang) {
  root.innerHTML = `
    <div class="estimate-heading">
      <strong></strong>
      <button type="button" class="sort-estimates"></button>
    </div>
    <div class="estimate-list" role="list"></div>
    <div class="estimate-hint"></div>
    <form class="estimate-add">
      <input autocomplete="off" />
      <button type="submit"></button>
    </form>
    <div class="estimate-error" role="alert"></div>`;
  const list = root.querySelector(".estimate-list");
  const input = root.querySelector("input");
  const sort = root.querySelector(".sort-estimates");
  const alert = root.querySelector(".estimate-error");
  input.maxLength = Estimates.maxLength;
  let options = [...Estimates.defaults];
  let text, dragFrom, error;
  function showError(code) {
    error = code;
    alert.textContent = code ? text[code] || text.failed : "";
  }

  function move(from, to) {
    if (from === to) return;
    options.splice(to, 0, options.splice(from, 1)[0]);
    render();
  }

  function render() {
    list.replaceChildren();
    sort.disabled = options.length < 2;
    options.forEach((label, index) => {
      const item = document.createElement("div");
      item.className = "estimate-item";
      item.setAttribute("role", "listitem");
      item.draggable = true;
      item.ondragstart = event => {
        dragFrom = index;
        event.dataTransfer.setData("text/plain", label);
        event.dataTransfer.effectAllowed = "move";
      };
      item.ondragover = event => {
        if (dragFrom == null) return;
        event.preventDefault();
        item.classList.add("drop-target");
      };
      item.ondragleave = () => item.classList.remove("drop-target");
      item.ondragend = () => {
        dragFrom = null;
        list.querySelector(".drop-target")?.classList.remove("drop-target");
      };
      item.ondrop = event => {
        event.preventDefault();
        item.classList.remove("drop-target");
        if (dragFrom != null) move(dragFrom, index);
        dragFrom = null;
      };

      const value = document.createElement("span");
      value.textContent = label;
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "remove";
      remove.textContent = "×";
      remove.title = text.remove + " · " + label;
      remove.setAttribute("aria-label", remove.title);
      remove.onclick = () => {
        options.splice(index, 1);
        showError(null);
        render();
      };
      item.append(value, remove);
      list.append(item);
    });
  }

  function translate(language) {
    text = editorText[language];
    root.querySelector("strong").textContent = text.title;
    root.querySelector(".estimate-hint").textContent = text.hint;
    sort.textContent = text.sort;
    input.placeholder = text.placeholder;
    input.setAttribute("aria-label", text.title);
    root.querySelector("form button").textContent = text.add;
    showError(error);
    render();
  }

  function add() {
    const label = input.value.trim();
    const next = [...options, label];
    const issue = label ? Estimates.validate(next) : "invalid";
    if (issue && issue !== "tooFew") {
      showError(issue);
      input.focus();
      return false;
    }
    options = next;
    input.value = "";
    showError(null);
    render();
    return true;
  }
  input.oninput = () => showError(null);
  root.querySelector("form").onsubmit = event => {
    event.preventDefault();
    if (add()) input.focus();
  };
  sort.onclick = () => {
    if (input.value.trim() && !add()) return;
    options.sort(Estimates.ascending);
    render();
  };
  translate(lang);
  return {
    translate, showError,
    reset(values) {
      options = [...values];
      input.value = "";
      showError(null);
      render();
    },
    read() {
      if (input.value.trim() && !add()) return null;
      const issue = Estimates.validate(options);
      showError(issue);
      if (issue) input.focus();
      return issue ? null : [...options];
    }
  };
}
