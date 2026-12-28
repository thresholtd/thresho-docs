class DocsXray extends HTMLElement {
  connectedCallback() {
    const show = event => {
      const part = event.target.closest?.('[data-part]')?.dataset.part;
      if (part) this.show(part);
    };
    for (const type of ['pointerover', 'focusin', 'click']) this.addEventListener(type, show);
  }

  show(part) {
    if (this.dataset.shown === part) return;
    this.dataset.shown = part;
    for (const button of this.querySelectorAll('button')) {
      button.setAttribute('aria-pressed', String(button.dataset.part === part));
    }
    for (const line of this.querySelectorAll('.xray__line')) line.classList.toggle('is-on', line.dataset.part === part);
    for (const note of this.querySelectorAll('.xray__notes p')) note.hidden = note.dataset.part !== part;
  }
}

customElements.define('docs-xray', DocsXray);
