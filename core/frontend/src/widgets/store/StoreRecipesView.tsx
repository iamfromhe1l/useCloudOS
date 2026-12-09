import { useEffect, useRef, useState } from 'react'

import { type LocalRecipe, localRecipes, RecipePreview } from '@/features/catalog-recipes'
import { EmptyState, Icon, PillButton, TonalSurface } from '@/shared/ui'

export function StoreRecipesView({
  back,
  recipes = localRecipes,
}: {
  back: () => void
  recipes?: readonly LocalRecipe[]
}) {
  const [selected, setSelected] = useState<string | null>(null)
  const backRef = useRef<HTMLButtonElement>(null)
  const recipe = recipes.find((item) => item.id === selected)
  useEffect(() => {
    backRef.current?.focus()
  }, [])
  return (
    <div className="mx-auto max-w-4xl min-w-0 space-y-5 p-4 sm:p-8">
      <PillButton
        ref={backRef}
        tone="quiet"
        onClick={back}
        icon={<Icon name="arrowBack" className="size-5" />}
      >
        All applications
      </PillButton>
      <header>
        <h2 className="text-title-large font-semibold">Recipes</h2>
        <p className="mt-1 text-body-small text-on-surface-variant">
          Curated local collections to review. Package availability and installed status are
          unknown.
        </p>
      </header>
      {recipes.length === 0 ? (
        <EmptyState
          title="No local recipes"
          message="No curated recipes are supplied with this Store."
        />
      ) : (
        <>
          <TonalSurface className="space-y-3">
            <h3 className="text-title-medium font-semibold">Choose a collection</h3>
            <div role="group" aria-label="Local recipes" className="flex flex-wrap gap-2">
              {recipes.map((item) => (
                <PillButton
                  key={item.id}
                  className="max-w-full wrap-anywhere whitespace-normal"
                  tone={item.id === selected ? 'primary' : 'neutral'}
                  aria-pressed={item.id === selected}
                  onClick={() => setSelected(item.id)}
                >
                  {item.label}
                </PillButton>
              ))}
            </div>
          </TonalSurface>
          <RecipePreview source={recipe ? recipe.source : null} />
        </>
      )}
    </div>
  )
}
