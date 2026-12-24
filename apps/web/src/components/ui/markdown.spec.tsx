import { render } from '@testing-library/react';
import { Markdown } from './markdown';

const show = (text: string) => render(<Markdown text={text} />).container;

describe('Markdown', () => {
  it('renders lists and emphasis', () => {
    const view = show('**bold**\n\n- one\n- two');
    expect(view.querySelector('strong')!.textContent).toBe('bold');
    expect(view.querySelectorAll('li')).toHaveLength(2);
  });

  it('lets a wide table scroll by itself, also with the keyboard', () => {
    const table = show('Before\n\n| a | b |\n|---|---|\n| 1 | 2 |').querySelector('table')!;
    expect(table.parentElement!.tabIndex).toBe(0);
    expect(table.parentElement!.children).toHaveLength(1);
  });

  it('renders no image, so nothing is fetched from an address in the text', () => {
    expect(show('![x](https://evil.example/?d=1)').querySelector('img')).toBeNull();
  });

  it('drops raw HTML', () => {
    const view = show('<b>x</b> <img src=x onerror=alert(1)>');
    expect(view.querySelector('b, img')).toBeNull();
  });

  it('gives a script link no address', () => {
    const view = show('[a](javascript:alert(1))');
    expect(view.innerHTML).not.toContain('javascript:');
    expect(view.textContent).toBe('a');
  });

  it('shows where a link goes, and opens it safely', () => {
    const link = show('[my profile](https://example.com/p)').querySelector('a')!;
    expect(link.textContent).toBe('my profile (https://example.com/p)');
    expect([link.getAttribute('rel'), link.target]).toEqual(['noopener noreferrer nofollow', '_blank']);
    expect(show('<https://example.com/>').querySelector('a')!.textContent).toBe('https://example.com/');
  });
});
