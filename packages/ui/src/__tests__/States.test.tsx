import { fireEvent, render, screen } from '@testing-library/react-native';

import { EmptyState, ErrorState, SignedOutPrompt } from '../States';

describe('EmptyState', () => {
  it('shows a title alone, with no icon, body or buttons unless given', () => {
    render(<EmptyState testID="e" title="No songs yet" />);
    expect(screen.getByTestId('e')).toHaveTextContent('No songs yet');
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });

  it('shows the body and up to two actions: the first primary, the second secondary', () => {
    const find = jest.fn();
    const other = jest.fn();
    render(
      <EmptyState
        testID="e"
        icon="musical-notes-outline"
        title="No songs yet"
        body="Songs you make show up here."
        action={{ testID: 'e-find', label: 'Find a song', onPress: find }}
        secondaryAction={{ testID: 'e-other', label: 'Make any song', onPress: other }}
      />,
    );
    expect(screen.getByText('Songs you make show up here.')).toBeTruthy();
    expect(screen.getByTestId('e-find').props.className).toContain('bg-primary');
    expect(screen.getByTestId('e-other').props.className).toContain('bg-card');
    fireEvent.press(screen.getByTestId('e-find'));
    fireEvent.press(screen.getByTestId('e-other'));
    expect(find).toHaveBeenCalledTimes(1);
    expect(other).toHaveBeenCalledTimes(1);
  });

  it('is centred on a screen and start-aligned inline', () => {
    const { rerender } = render(<EmptyState testID="e" title="Nothing" />);
    expect(screen.getByTestId('e').props.className).toContain('items-center');
    expect(screen.getByText('Nothing').props.className).toContain('text-center');
    rerender(<EmptyState testID="e" title="Nothing" layout="inline" />);
    expect(screen.getByTestId('e').props.className).toContain('items-start');
    expect(screen.getByText('Nothing').props.className).not.toContain('text-center');
  });

  it('is not a live region: an empty list is not news', () => {
    render(<EmptyState testID="e" title="Nothing" />);
    expect(screen.getByTestId('e').props.accessibilityLiveRegion).toBeUndefined();
  });
});

describe('ErrorState', () => {
  it('says what happened in neutral text (not the danger colour), announced on Android', () => {
    render(<ErrorState testID="err" title="Couldn't load your songs." body="Check your connection." />);
    expect(screen.getByTestId('err').props.accessibilityLiveRegion).toBe('polite');
    expect(screen.getByText("Couldn't load your songs.").props.className).not.toContain('text-danger');
    expect(screen.getByText('Check your connection.')).toBeTruthy();
  });

  it('its retry is a quiet (secondary) button', () => {
    const retry = jest.fn();
    render(<ErrorState testID="err" title="Failed" action={{ testID: 'err-retry', label: 'Try again', onPress: retry }} />);
    expect(screen.getByTestId('err-retry').props.className).toContain('bg-card');
    fireEvent.press(screen.getByTestId('err-retry'));
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it('takes a second action and no icon', () => {
    render(
      <ErrorState
        testID="err"
        icon={null}
        title="Failed"
        action={{ testID: 'a', label: 'Try again', onPress: jest.fn() }}
        secondaryAction={{ testID: 'b', label: 'Get help', onPress: jest.fn() }}
      />,
    );
    expect(screen.getAllByRole('button')).toHaveLength(2);
  });
});

describe('SignedOutPrompt', () => {
  it('shows the title, each body line, the primary action and an optional secondary', () => {
    const signIn = jest.fn();
    const find = jest.fn();
    const { rerender } = render(
      <SignedOutPrompt
        testID="so"
        title="Your karaoke videos"
        body={['Make a karaoke version of any song.', 'Sign in to see the ones you have made.']}
        primary={{ testID: 'so-signin', label: 'Sign in', onPress: signIn }}
      />,
    );
    expect(screen.getByText('Your karaoke videos')).toBeTruthy();
    expect(screen.getByTestId('so-line-0')).toHaveTextContent('Make a karaoke version of any song.');
    expect(screen.getByTestId('so-line-1')).toHaveTextContent('Sign in to see the ones you have made.');
    expect(screen.getAllByRole('button')).toHaveLength(1);
    fireEvent.press(screen.getByTestId('so-signin'));
    expect(signIn).toHaveBeenCalledTimes(1);

    rerender(
      <SignedOutPrompt
        testID="so"
        title="Your karaoke videos"
        body={[]}
        primary={{ testID: 'so-signin', label: 'Sign in', onPress: signIn }}
        secondary={{ testID: 'so-find', label: 'Find a song', onPress: find }}
      />,
    );
    expect(screen.getByTestId('so-signin').props.className).toContain('bg-primary');
    expect(screen.getByTestId('so-find').props.className).toContain('bg-card');
    fireEvent.press(screen.getByTestId('so-find'));
    expect(find).toHaveBeenCalledTimes(1);
  });
});
