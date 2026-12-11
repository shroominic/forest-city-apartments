// Element.replaceChildren is unavailable on some early Safari 14 devices.
export function replaceContent(element, ...children) {
  element.textContent = '';
  element.append(...children);
}
