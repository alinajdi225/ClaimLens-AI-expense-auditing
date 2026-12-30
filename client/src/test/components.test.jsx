import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import FindingList from '../components/FindingList';
import { RiskMeter, StatusBadge, VerdictBadge } from '../components/badges';
import { formatMoney } from '../lib/format';

describe('badges', () => {
  it('labels status and verdict with text, not color alone', () => {
    render(
      <>
        <StatusBadge status="needs_info" />
        <VerdictBadge verdict="violation" />
      </>,
    );
    expect(screen.getByText('Needs info')).toBeInTheDocument();
    expect(screen.getByText('Violation')).toBeInTheDocument();
  });

  it('renders a risk meter with an accessible value', () => {
    render(<RiskMeter score={72} />);
    expect(screen.getByRole('meter', { name: 'Risk score' })).toHaveAttribute('aria-valuenow', '72');
    expect(screen.getByText(/High/)).toBeInTheDocument();
  });
});

describe('FindingList', () => {
  it('shows findings with their policy citations', () => {
    render(
      <FindingList
        findings={[
          {
            rule: 'Client meal limit',
            severity: 'violation',
            explanation: '156 USD per person exceeds 90 USD.',
            source: 'ai',
            citations: [{ section: '4.2 Client and team meals', text: 'up to 90 USD per person' }],
          },
          { rule: 'Possible duplicate submission', severity: 'violation', explanation: 'Same merchant, date and total.', source: 'system', citations: [] },
        ]}
      />,
    );
    expect(screen.getByText('Client meal limit')).toBeInTheDocument();
    expect(screen.getByText('4.2 Client and team meals:')).toBeInTheDocument();
    expect(screen.getByText('Rule check')).toBeInTheDocument();
    expect(screen.getByText('AI audit')).toBeInTheDocument();
  });

  it('has an empty state', () => {
    render(<FindingList findings={[]} />);
    expect(screen.getByText(/No issues found/)).toBeInTheDocument();
  });
});

describe('format', () => {
  it('formats money and handles missing values', () => {
    expect(formatMoney(null)).toBe('—');
    expect(formatMoney(12.5, 'USD')).toContain('12.50');
  });
});
