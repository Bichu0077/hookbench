import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SchemaDriftDiff } from '../components/SchemaDriftDiff.jsx';

afterEach(() => {
  cleanup();
});

describe('SchemaDriftDiff', () => {
  it('renders added, removed, and type_changed diffs and triggers baseline update', () => {
    const onAcceptBaseline = vi.fn();
    const diffs = [
      {
        path: 'payload.payment.entity.tax_regime',
        changeType: 'added',
        expectedType: null,
        actualType: 'string',
      },
      {
        path: 'payload.payment.entity.legacy_code',
        changeType: 'removed',
        expectedType: 'string',
        actualType: null,
      },
      {
        path: 'payload.payment.entity.amount',
        changeType: 'type_changed',
        expectedType: 'number',
        actualType: 'string',
      },
    ];

    render(
      <SchemaDriftDiff
        driftStatus="drifted"
        driftDiffs={diffs}
        onAcceptBaseline={onAcceptBaseline}
      />
    );

    expect(screen.getByText('3 structural differences detected')).toBeInTheDocument();
    expect(screen.getByText('payload.payment.entity.tax_regime')).toBeInTheDocument();
    expect(screen.getByText('payload.payment.entity.legacy_code')).toBeInTheDocument();
    expect(screen.getByText('payload.payment.entity.amount')).toBeInTheDocument();
    expect(screen.getByText('Added')).toBeInTheDocument();
    expect(screen.getByText('Removed')).toBeInTheDocument();
    expect(screen.getByText('Type Changed')).toBeInTheDocument();

    const acceptBtn = screen.getByRole('button', { name: 'Accept as New Baseline' });
    fireEvent.click(acceptBtn);
    expect(onAcceptBaseline).toHaveBeenCalledTimes(1);
  });

  it('renders clean empty state when there is zero schema drift', () => {
    render(<SchemaDriftDiff driftStatus="clean" driftDiffs={[]} />);

    expect(screen.getByText('Zero Schema Drift')).toBeInTheDocument();
    expect(
      screen.getByText('Every field path and JSON value type matches the endpoint baseline schema.')
    ).toBeInTheDocument();
  });

  it('renders baseline state for baseline events', () => {
    render(<SchemaDriftDiff driftStatus="baseline" driftDiffs={[]} />);
    expect(screen.getByText('Active Schema Baseline')).toBeInTheDocument();
  });
});
