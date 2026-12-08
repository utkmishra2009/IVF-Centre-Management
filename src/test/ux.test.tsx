import { act, fireEvent, render, screen } from '@testing-library/react';
import { project, rubberband, VelocityTracker } from '../utils/motion';
import { StatusBadge, TypeTag } from '../components/ui/Badge';
import { CoupleAvatar, EmbryoGlyph, SpectrumRing } from '../components/ui/Graphics';
import { ToastProvider, useToast } from '../store/toast';
import { MODULE_ICON } from '../config/moduleIcons';
import { NAV_ITEMS } from '../config/navigation';

describe('motion helpers', () => {
  it('projects momentum with Apple’s decay form', () => {
    expect(project(0)).toBe(0);
    expect(project(1000, 0.99)).toBeCloseTo(99, 0);
    expect(project(-500)).toBeLessThan(0);
  });
  it('rubber-bands progressively and never exceeds the raw overshoot', () => {
    const a = rubberband(50, 600);
    const b = rubberband(400, 600);
    expect(a).toBeLessThan(50);
    expect(b).toBeLessThan(400);
    expect(b / 400).toBeLessThan(a / 50);
  });
  it('velocity tracker starts at zero', () => {
    const v = new VelocityTracker();
    expect(v.velocity()).toBe(0);
  });
});

describe('status tags and graphics', () => {
  it('every status tag carries a glyph and its word (never colour alone)', () => {
    const { container } = render(<StatusBadge status="Frozen" />);
    expect(container.querySelector('svg')).toBeTruthy();
    expect(screen.getByText('Frozen')).toBeInTheDocument();
    expect(container.firstElementChild?.className).toContain('tag--');
  });
  it('unknown statuses still get a glyph', () => {
    const { container } = render(<StatusBadge status="Something new" />);
    expect(container.querySelector('svg')).toBeTruthy();
  });
  it('renders type tags, couple avatars, embryo glyphs and the progress ring', () => {
    render(
      <>
        <TypeTag type="ICSI" />
        <CoupleAvatar id="CPL-1" female="Aditi" male="Karan" />
        <EmbryoGlyph day={5} stage="Expanded blastocyst" />
        <SpectrumRing value={3} max={11} />
      </>,
    );
    expect(screen.getByText('ICSI')).toBeInTheDocument();
    expect(screen.getByText('A')).toBeInTheDocument();
    expect(screen.getByText('K')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: '3 of 11' })).toBeInTheDocument();
  });
  it('every navigable module has an icon tile', () => {
    NAV_ITEMS.forEach((n) => expect(MODULE_ICON[n.key]).toBeTruthy());
  });
});

describe('forgiving actions', () => {
  function Harness({ commit, undo }: { commit: () => void; undo: () => void }) {
    const t = useToast();
    return <button onClick={() => t.undoable('Done', 'msg', commit, undo)}>go</button>;
  }
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('commits after the grace period', async () => {
    const commit = vi.fn();
    render(<ToastProvider><Harness commit={commit} undo={() => {}} /></ToastProvider>);
    fireEvent.click(screen.getByText('go'));
    expect(commit).not.toHaveBeenCalled();
    await act(async () => { vi.advanceTimersByTime(5100); });
    expect(commit).toHaveBeenCalledTimes(1);
  });
  it('Undo cancels the commit and restores state', async () => {
    const commit = vi.fn();
    const undo = vi.fn();
    render(<ToastProvider><Harness commit={commit} undo={undo} /></ToastProvider>);
    fireEvent.click(screen.getByText('go'));
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await act(async () => { vi.advanceTimersByTime(6000); });
    expect(commit).not.toHaveBeenCalled();
    expect(undo).toHaveBeenCalledTimes(1);
  });
});
