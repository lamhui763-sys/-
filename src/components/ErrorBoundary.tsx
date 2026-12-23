import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return {
      hasError: true,
      message: error instanceof Error ? error.message : '畫面渲染發生未預期異常',
    };
  }

  override render() {
    if (this.state.hasError) {
      return (
        <div className="w-full h-full flex items-center justify-center bg-[#0f2730] text-[#efe3c8] p-6">
          <div className="max-w-md w-full rounded-2xl bg-[#181311] border border-[#D99B38]/45 p-6 space-y-3 shadow-2xl">
            <h2 className="text-lg font-bold text-[#F6C445]">畫面載入恢復中</h2>
            <p className="text-xs text-[#C4B28F] leading-relaxed">
              偵測到介面渲染異常（{this.state.message}），已阻止白屏發生。點擊下方按鈕即可立即重新載入島嶼狀態。
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="w-full py-2.5 px-4 rounded-xl bg-[#D99B38] hover:bg-[#E8AD48] text-[#16110E] text-xs font-bold cursor-pointer"
            >
              重新整理並恢復遊戲
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
