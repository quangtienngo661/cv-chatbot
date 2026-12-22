import { Button } from '../../components/ui/button';

export function AppHeader(props: { talking: boolean; onStartOver: () => void; onClose: () => void }) {
  return (
    <header>
      <div className="bar">
        <h1 className="brand">CV Feedback</h1>
        {props.talking && (
          <>
            <Button variant="bare" onClick={props.onStartOver}>
              Start over
            </Button>
            <Button variant="bare" onClick={props.onClose}>
              Close chat
            </Button>
          </>
        )}
      </div>
    </header>
  );
}
