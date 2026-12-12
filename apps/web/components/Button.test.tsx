import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Button } from './Button';

describe('Button design system', () => {
  it('uses the primary action styles and an enabled pointer cursor', () => {
    const markup = renderToStaticMarkup(<Button variant="primary">Save</Button>);

    expect(markup).toContain('bg-button-primary');
    expect(markup).toContain('hover:bg-button-primary-hover');
    expect(markup).toContain('cursor-pointer');
    expect(markup).toContain('focus-visible:ring-4');
  });

  it('removes hover interactions from disabled buttons', () => {
    const markup = renderToStaticMarkup(
      <Button variant="danger" disabled className="hover:bg-red-50 active:bg-red-100">Delete</Button>,
    );

    expect(markup).toContain('disabled=""');
    expect(markup).toContain('cursor-not-allowed');
    expect(markup).toContain('opacity-55');
    expect(markup).not.toContain('hover:bg-red-50');
    expect(markup).not.toContain('active:bg-red-100');
    expect(markup).not.toContain('hover:bg-button-danger-hover');
  });
});
