import { Component } from 'react';
import { AlertTriangle, RotateCw } from 'lucide-react';

export class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      errorMessage: error?.message || 'An unexpected rendering error occurred.',
    };
  }

  componentDidCatch(error, info) {
    if (import.meta.env.DEV) {
      console.error('[Hookbench ErrorBoundary]', error, info);
    }
  }

  handleReload = () => {
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-[#F7F7F5] p-6">
          <div className="w-full max-w-md rounded-lg border border-[#E4E4E0] bg-white p-6">
            <div className="flex items-center gap-2 text-[#B91C1C]">
              <AlertTriangle className="h-4 w-4" strokeWidth={1.75} />
              <h1 className="text-sm font-semibold">Workbench Render Error</h1>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-[#5C5C57]">
              {this.state.errorMessage}
            </p>
            <button
              type="button"
              onClick={this.handleReload}
              className="mt-4 inline-flex items-center gap-1.5 rounded-md bg-[#18181B] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#27272A]"
            >
              <RotateCw className="h-3.5 w-3.5" strokeWidth={1.75} />
              Reload Application
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
