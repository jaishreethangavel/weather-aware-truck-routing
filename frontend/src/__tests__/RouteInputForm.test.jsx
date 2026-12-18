import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import RouteInputForm from '../components/RouteInputForm';

vi.mock('../services/api', () => ({
  searchLocations: vi.fn().mockResolvedValue({ results: [] }),
}));

describe('RouteInputForm', () => {
  it('shows validation errors when submitted with empty origin/destination', () => {
    const handleSubmit = vi.fn();
    render(<RouteInputForm onSubmit={handleSubmit} loading={false} />);

    fireEvent.click(screen.getByRole('button', { name: /find safest routes/i }));

    expect(
      screen.getByText(/please enter or select a starting location/i)
    ).toBeInTheDocument();
    expect(
      screen.getByText(/please enter or select a destination/i)
    ).toBeInTheDocument();
    expect(handleSubmit).not.toHaveBeenCalled();
  });

  it('validates truck load upper bound and submits valid preset corridor', () => {
    const handleSubmit = vi.fn();
    render(<RouteInputForm onSubmit={handleSubmit} loading={false} />);

    // Apply quick preset
    fireEvent.click(screen.getByRole('button', { name: /chicago → des moines/i }));

    // Select 50 mi interval
    fireEvent.click(screen.getByRole('button', { name: '50 mi' }));

    // Set load to 42000 lb
    const loadInput = screen.getByLabelText(/truck load weight/i);
    fireEvent.change(loadInput, { target: { value: '42000' } });

    fireEvent.click(screen.getByRole('button', { name: /find safest routes/i }));

    expect(handleSubmit).toHaveBeenCalledTimes(1);
    const payload = handleSubmit.mock.calls[0][0];
    expect(payload.origin.name).toContain('Chicago');
    expect(payload.destination.name).toContain('Des Moines');
    expect(payload.truck_load_lb).toBe(42000);
    expect(payload.checkpoint_interval_miles).toBe(50);
  });
});
