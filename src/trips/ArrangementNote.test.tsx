/** @vitest-environment jsdom */
import { render, screen, cleanup } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { afterEach, expect, test } from 'vitest'
import { ArrangementNote } from './ArrangementNote'

afterEach(cleanup)

test('preserves share text, line breaks, query parameters and punctuation', () => {
  const xhs = 'https://xhslink.com/a/copied'
  const instagram = 'https://www.instagram.com/p/sample/?igsh=a_b%2B&next=b'
  const facebook = 'https://www.facebook.com/share/r/abc/?mibextid=xyz'
  const body = `小红书：${xhs}，复制这条消息。\n(${instagram}), Facebook: ${facebook}!`
  const { container } = render(<ArrangementNote body={body} className="trip-note" />)
  expect(container.querySelector('p')?.textContent).toBe(body)
  for (const url of [xhs, instagram, facebook]) {
    const link = screen.getByRole('link', { name: url })
    expect(link).toHaveAttribute('href', url)
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', 'noopener noreferrer')
  }
})

test('retains balanced parentheses but not the closing wrapper', () => {
  render(<ArrangementNote body="(https://example.com/a(b)); [http://example.org/?id=2]." className="trip-note" />)
  expect(screen.getByRole('link', { name: 'https://example.com/a(b)' })).toHaveAttribute('href', 'https://example.com/a(b)')
  expect(screen.getByRole('link', { name: 'http://example.org/?id=2' })).toHaveAttribute('href', 'http://example.org/?id=2')
})

test('leaves non-web schemes, stale URLs, credential URLs and markup as text', () => {
  const body = 'javascript:alert(1) data:text/plain,hello http:// https://login@example.test/ <img src=x>'
  const { container } = render(<ArrangementNote body={body} className="discussion-message" />)
  expect(container.querySelector('p')?.textContent).toBe(body)
  expect(container.querySelector('img')).toBeNull()
  expect(screen.queryByRole('link')).not.toBeInTheDocument()
})
